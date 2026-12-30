# R8 rules. Keep them narrow: package-wide "keep everything" rules lower Google Play's DEX
# optimization score (tools/r8_score.py prints it, the release workflow fails under 25%).

# JS bridge methods, called by name from the WebView
-keepclassmembers class com.fxerkan.zikirci.** {
    @android.webkit.JavascriptInterface <methods>;
}

# Huawei watch link: MainActivity finds it by name (only in builds with huawei.properties)
-keep class com.fxerkan.zikirci.HuaweiLink { public static void start(android.content.Context); }

# sherpa-onnx: the native library reads these classes and their fields by name (JNI)
-keep class com.k2fsa.sherpa.onnx.** { *; }

# Huawei Wear Engine (rules from Huawei's documentation: binder and JSON classes used by name)
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.huawei.wearengine.** { *; }
-dontwarn com.huawei.**

# readable crash reports; Play gets mapping.txt inside the bundle
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
