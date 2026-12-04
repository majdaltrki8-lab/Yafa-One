# Yafa One Android R8 / ProGuard Security Rules

# Preserve Capacitor Bridge, Plugins, and WebView JS Interface
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod public <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*,JavascriptInterface

# Keep app's MainActivity and Capacitor bridge entry points
-keep class com.yafaone.app.MainActivity { *; }

# Keep Firebase Auth, App Check, Firestore & Storage classes reflected at runtime
-keep class com.google.firebase.** { *; }
-keep class com.google.android.gms.** { *; }
-dontwarn org.apache.**
-dontwarn com.google.firebase.**

