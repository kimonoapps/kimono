import FileProvider
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Kimono Drive in the share sheet: files, photos and videos shared from any
/// app (Files, Photos, Mail…) go up to a folder of the person's Drive, signed
/// in with the app's sign-in and sent the way the Files extension sends them.
final class ShareViewController: UIViewController {
    private var model: ShareModel?

    override func viewDidLoad() {
        super.viewDidLoad()
        let model = ShareModel(items: extensionContext?.inputItems as? [NSExtensionItem] ?? [])
        model.finish = { [weak self] sent in
            if sent { self?.extensionContext?.completeRequest(returningItems: nil) }
            else { self?.extensionContext?.cancelRequest(withError: NSError(domain: NSCocoaErrorDomain, code: NSUserCancelledError)) }
        }
        self.model = model
        let host = UIHostingController(rootView: ShareView(model: model))
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)
        model.start()
    }
}

/// A folder to save into, as the share sheet walks down to it.
struct Place: Hashable { let id: String; let title: String }

@MainActor
final class ShareModel: ObservableObject {
    enum Stage: Equatable { case loading, signedOut, choosing, sending, sent, failed(String) }

    @Published var stage: Stage = .loading
    @Published var spaces: [Drive.Space] = []
    @Published var path: [Place] = []
    /// What's shared, copied out of the sharing app (nil while it's still being copied).
    @Published var files: [URL]?
    @Published var progress: Double = 0
    var finish: (Bool) -> Void = { _ in }

    private let items: [NSExtensionItem]
    private var sending: Task<Void, Never>?
    private var watching: NSKeyValueObservation?
    private let scratch = FileManager.default.temporaryDirectory.appendingPathComponent("share-" + UUID().uuidString, isDirectory: true)

    init(items: [NSExtensionItem]) { self.items = items }

    func start() {
        Task { files = await Self.gather(items.flatMap { $0.attachments ?? [] }, into: scratch) }
        Task {
            do {
                /* Spaces a file can be added to: not one they only view, and not Notes' (it holds notebooks). */
                spaces = try await Drive.shared.spaces().filter { $0.role != "viewer" && $0.purpose != "notes" }
                if spaces.count == 1, let only = spaces.first { path = [Place(id: only.rootId, title: only.title)] }
                stage = spaces.isEmpty ? .failed("You have no Drive space to add files to.") : .choosing
            } catch {
                stage = Self.signedOut(error) ? .signedOut : .failed(Self.words(error))
            }
        }
    }

    func cancel() {
        sending?.cancel()
        clean()
        finish(false)
    }

    /// Sends every shared file into [folder], one after another, with one progress for them all.
    func send(to folder: String) {
        guard let files, !files.isEmpty else { return }
        stage = .sending
        progress = 0
        let sizes = files.map { (try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize).map(Int64.init) ?? 0 }
        let all = Progress(totalUnitCount: max(1, sizes.reduce(0, +)))
        watching = all.observe(\.fractionCompleted) { [weak self] p, _ in
            let done = p.fractionCompleted
            Task { @MainActor in self?.progress = done }
        }
        sending = Task {
            do {
                for (file, size) in zip(files, sizes) {
                    let one = Progress(totalUnitCount: max(1, size), parent: all, pendingUnitCount: max(1, size))
                    _ = try await Upload.send(file, metadata: ["filename": file.lastPathComponent, "folder": folder], progress: one)
                }
                stage = .sent
                clean()
                try? await Task.sleep(nanoseconds: 900_000_000)
                finish(true)
            } catch is CancellationError {
            } catch {
                stage = Self.signedOut(error) ? .signedOut : .failed(Self.words(error))
            }
        }
    }

    private func clean() { try? FileManager.default.removeItem(at: scratch) }

    static func signedOut(_ error: Error) -> Bool {
        (error as? NSFileProviderError)?.code == .notAuthenticated
    }

    static func words(_ error: Error) -> String {
        switch (error as? NSFileProviderError)?.code {
        case .serverUnreachable?: return "Kimono can't be reached. Check your connection and try again."
        case .insufficientQuota?: return "There's no room left in this space."
        case .noSuchItem?: return "That folder isn't there any more."
        default: return error.localizedDescription
        }
    }

    // MARK: What's shared

    /// Copies each shared thing out to a file of its own (the sharing app's copy is only lent while it's read).
    nonisolated static func gather(_ providers: [NSItemProvider], into dir: URL) async -> [URL] {
        var out: [URL] = []
        for provider in providers {
            if let url = await copy(provider, into: dir) { out.append(url) }
        }
        return out
    }

    /// The fullest form it's offered in (a photo as its HEIC or JPEG, a video as its movie, a document as itself), kept under its own name.
    private nonisolated static func copy(_ provider: NSItemProvider, into dir: URL) async -> URL? {
        guard let type = provider.registeredTypeIdentifiers.compactMap({ UTType($0) }).first(where: { $0.conforms(to: .data) }) else { return nil }
        let suggested = provider.suggestedName
        return await withCheckedContinuation { (done: CheckedContinuation<URL?, Never>) in
            _ = provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, _ in
                guard let url else { done.resume(returning: nil); return }
                var name = url.lastPathComponent
                if let suggested, !suggested.isEmpty {
                    name = suggested
                    if (name as NSString).pathExtension.isEmpty {
                        let ext = url.pathExtension.isEmpty ? type.preferredFilenameExtension : url.pathExtension
                        if let ext { name += "." + ext }
                    }
                }
                name = name.replacingOccurrences(of: "/", with: "-")
                /* A folder each: two photos may share a name. */
                let own = dir.appendingPathComponent(UUID().uuidString, isDirectory: true)
                do {
                    try FileManager.default.createDirectory(at: own, withIntermediateDirectories: true)
                    let kept = own.appendingPathComponent(name)
                    try FileManager.default.copyItem(at: url, to: kept)
                    done.resume(returning: kept)
                } catch {
                    done.resume(returning: nil)
                }
            }
        }
    }
}

extension Drive.Space {
    var title: String { name?.isEmpty == false ? name! : "Space" }
}

// MARK: The sheet

struct ShareView: View {
    @ObservedObject var model: ShareModel

    var body: some View {
        NavigationStack(path: $model.path) {
            Group {
                switch model.stage {
                case .loading: ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
                case .signedOut: Notice(symbol: "person.crop.circle.badge.exclamationmark", text: "Sign in to Kimono first, then share again.")
                case .failed(let why): Notice(symbol: "exclamationmark.triangle", text: why)
                case .sending, .sent: Sending(model: model)
                case .choosing:
                    List(model.spaces, id: \.id) { space in
                        NavigationLink(value: Place(id: space.rootId, title: space.title)) {
                            Label(space.title, systemImage: "square.stack")
                        }
                    }
                }
            }
            .navigationTitle("Kimono Drive")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { model.cancel() } } }
            .navigationDestination(for: Place.self) { place in FolderView(model: model, place: place) }
        }
    }
}

/// A folder's folders, to go further down, and the button that saves here.
struct FolderView: View {
    @ObservedObject var model: ShareModel
    let place: Place
    @State private var folders: [Drive.Node]?
    @State private var problem: String?

    var body: some View {
        Group {
            if model.stage == .sending || model.stage == .sent {
                Sending(model: model)
            } else if case .failed(let why) = model.stage {
                Notice(symbol: "exclamationmark.triangle", text: why)
            } else {
                List {
                    if let folders {
                        ForEach(folders, id: \.id) { folder in
                            NavigationLink(value: Place(id: folder.id, title: folder.name)) { Label(folder.name, systemImage: "folder") }
                        }
                        if folders.isEmpty { Text("No folders in here").foregroundStyle(.secondary) }
                    } else if let problem {
                        Text(problem).foregroundStyle(.secondary)
                    } else {
                        ProgressView().frame(maxWidth: .infinity)
                    }
                }
                .safeAreaInset(edge: .bottom) { saveBar }
            }
        }
        .navigationTitle(place.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Cancel") { model.cancel() } } }
        .task {
            do { folders = try await Drive.shared.children(place.id).filter { $0.kind == "folder" } }
            catch { problem = ShareModel.words(error) }
        }
    }

    private var saveBar: some View {
        let count = model.files?.count ?? 0
        return Button {
            model.send(to: place.id)
        } label: {
            Text(model.files == nil ? "Getting ready…" : count == 0 ? "Nothing here can be saved" : count == 1 ? "Save here" : "Save \(count) files here")
                .font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6)
        }
        .buttonStyle(.borderedProminent)
        .disabled(count == 0)
        .padding()
        .background(.bar)
    }
}

struct Sending: View {
    @ObservedObject var model: ShareModel

    var body: some View {
        VStack(spacing: 16) {
            if model.stage == .sent {
                Image(systemName: "checkmark.circle.fill").font(.system(size: 44)).foregroundStyle(.tint)
                Text("Saved to Kimono Drive").font(.headline)
            } else {
                ProgressView(value: model.progress).frame(maxWidth: 260)
                Text(model.files?.count == 1 ? "Uploading…" : "Uploading \(model.files?.count ?? 0) files…").foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct Notice: View {
    let symbol: String
    let text: String

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: symbol).font(.system(size: 36)).foregroundStyle(.secondary)
            Text(text).multilineTextAlignment(.center)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
