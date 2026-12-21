import UIKit
import Capacitor
import OfflineTts

/// Hosts the web app and registers the app's own native plugins (ZikirVoice, ZikirWatch),
/// which lives in this target rather than in an npm package.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ZikirVoicePlugin())
        bridge?.registerPluginInstance(ZikirWatchPlugin())
        bridge?.registerPluginInstance(OfflineTtsPlugin())   // natural voices (ios/App/OfflineTts)
    }
}
