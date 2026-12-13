# Discord's Social SDK and Kimono's JNI layer are reached from native code by class and method name.
-keep class com.discord.** { *; }
-keep class org.webrtc.** { *; }
-keep class app.kimono.discordsdk.** { *; }
-dontwarn com.discord.**
-dontwarn org.webrtc.**
