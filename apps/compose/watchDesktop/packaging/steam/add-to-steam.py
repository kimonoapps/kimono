#!/usr/bin/env python3
"""Adds Kimono Watch to Steam as a non-Steam game that opens as the TV app, with its artwork.
Steam must be closed: it reads shortcuts.vdf when it starts and writes it back when it quits.
Usage: add-to-steam.py <launcher> <artwork dir>"""
import binascii, glob, os, shutil, struct, sys

exe, art = sys.argv[1], sys.argv[2]
name = "Kimono Watch"
quoted = f'"{exe}"'
appid = (binascii.crc32((quoted + name).encode()) & 0xFFFFFFFF) | 0x80000000

def entry(index):
    def s(k, v): return b"\x01" + k.encode() + b"\x00" + v.encode() + b"\x00"
    def i(k, v): return b"\x02" + k.encode() + b"\x00" + struct.pack("<I", v & 0xFFFFFFFF)
    return (b"\x00" + str(index).encode() + b"\x00"
            + i("appid", appid) + s("AppName", name) + s("Exe", quoted)
            + s("StartDir", '"' + os.path.dirname(exe) + '"') + s("icon", "{grid}/%d_icon.png" % appid)
            + s("ShortcutPath", "") + s("LaunchOptions", "--tv") + i("IsHidden", 0)
            + i("AllowDesktopConfig", 1) + i("AllowOverlay", 1) + i("OpenVR", 0) + i("Devkit", 0)
            + s("DevkitGameID", "") + i("DevkitOverrideAppID", 0) + i("LastPlayTime", 0)
            + s("FlatpakAppID", "") + s("sortas", "") + b"\x00tags\x00\x08" + b"\x08")

for config in glob.glob(os.path.expanduser("~/.local/share/Steam/userdata/*/config")):
    grid = os.path.join(config, "grid")
    os.makedirs(grid, exist_ok=True)
    for src, dst in [("cover.png", "%dp.png"), ("capsule.png", "%d.png"), ("hero.png", "%d_hero.png"), ("logo.png", "%d_logo.png"), ("icon.png", "%d_icon.png")]:
        shutil.copyfile(os.path.join(art, src), os.path.join(grid, dst % appid))
    path = os.path.join(config, "shortcuts.vdf")
    data = open(path, "rb").read() if os.path.exists(path) else b"\x00shortcuts\x00\x08\x08"
    if exe.encode() in data:
        print(f"{config}: already there (appid {appid})"); continue
    shutil.copyfile(path, path + ".before-kimono-watch") if os.path.exists(path) else None
    body = data[len(b"\x00shortcuts\x00"):-2]
    count, at = 0, 0
    # Count the entries already there: each starts with 00 "<n>" 00 at the top level.
    while at < len(body):
        assert body[at] == 0, "unexpected shortcuts.vdf layout"
        depth, at = 1, body.index(b"\x00", at + 1) + 1
        while depth:
            t = body[at]; at += 1
            if t == 8: depth -= 1; continue
            key_end = body.index(b"\x00", at); at = key_end + 1
            if t == 0: depth += 1
            elif t == 1: at = body.index(b"\x00", at) + 1
            elif t == 2: at += 4
            else: raise SystemExit(f"unknown type {t}")
        count += 1
    out = data[:-2] + entry(count).replace(b"{grid}", grid.encode()) + b"\x08\x08"
    open(path, "wb").write(out)
    print(f"{config}: added as #{count} (appid {appid})")
