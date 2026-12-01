import SwiftUI
import WebKit
import AVFoundation
import Speech

private func deviceHardwareModel() -> String {
    var systemInfo = utsname()
    uname(&systemInfo)
    let mirror = Mirror(reflecting: systemInfo.machine)
    return mirror.children.reduce(into: "") { acc, element in
        guard let value = element.value as? Int8, value != 0 else { return }
        acc.append(Character(UnicodeScalar(UInt8(value))))
    }
}

private func physicalScreenMetrics() -> [String: Any] {
    let model = deviceHardwareModel()
    let screen = UIScreen.main
    let scale = Double(screen.scale)
    let nativeScale = Double(screen.nativeScale > 0 ? screen.nativeScale : screen.scale)

    // Official Apple physical pixel density (PPI) table by hardware identifier
    let ppi: Double
    switch model {
    // 476 PPI (mini OLED)
    case "iPhone13,1", "iPhone14,4":
        ppi = 476.0
    // 458 PPI (X / XS / 11 Pro / 12 Pro Max / 13 Pro Max / 14 Plus)
    case "iPhone10,3", "iPhone10,6",
         "iPhone11,2", "iPhone11,4", "iPhone11,6",
         "iPhone12,3", "iPhone12,5",
         "iPhone13,4", "iPhone14,3", "iPhone14,8":
        ppi = 458.0
    // 401 PPI (6 / 6s / 7 / 8 Plus)
    case "iPhone7,1", "iPhone8,2", "iPhone9,2", "iPhone9,4", "iPhone10,2", "iPhone10,5":
        ppi = 401.0
    // 326 PPI (Retina LCD: 6/6s/7/8/SE/XR/11)
    case "iPhone7,2", "iPhone8,1", "iPhone8,4", "iPhone9,1", "iPhone9,3",
         "iPhone10,1", "iPhone10,4", "iPhone11,8", "iPhone12,1",
         "iPhone12,8", "iPhone14,6":
        ppi = 326.0
    // 460 PPI (iPhone 12 / 12 Pro / 13 / 13 Pro / 14 / 14 Pro / 14 Pro Max /
    //          15 series / 16 series / 17 series modern Super Retina XDR)
    case let id where id.hasPrefix("iPhone13,") || id.hasPrefix("iPhone14,")
                   || id.hasPrefix("iPhone15,") || id.hasPrefix("iPhone16,")
                   || id.hasPrefix("iPhone17,") || id.hasPrefix("iPhone18,"):
        ppi = 460.0
    default:
        // Fallback by display scale: modern 3x OLED iPhones are 460 PPI, 2x LCD are 326 PPI
        ppi = nativeScale >= 2.8 ? 460.0 : (nativeScale >= 2.4 ? 401.0 : 326.0)
    }

    // 1 CSS/UIKit logical point equals `nativeScale` physical pixels on iOS (handles Plus downsampling too).
    let pointsPerMM = (ppi / nativeScale) / 25.4
    return [
        "model": model,
        "ppi": ppi,
        "scale": scale,
        "nativeScale": nativeScale,
        "pointsPerMM": pointsPerMM
    ]
}

private func restoredCalculatorTheme() -> String {
    guard let saved = UserDefaults.standard.string(forKey: "calculatorState"),
          let data = saved.data(using: .utf8),
          let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let settings = object["settings"] as? [String: Any],
          let theme = settings["theme"] as? String else { return "samsung" }
    return theme
}

private func calculatorCanvas(_ theme: String) -> UIColor {
    if theme == "samsung-dark" { return UIColor(red: 5/255, green: 5/255, blue: 5/255, alpha: 1) }
    let light: UIColor
    switch theme {
    case "mint": light = UIColor(red: 242/255, green: 249/255, blue: 246/255, alpha: 1)
    case "blue": light = UIColor(red: 242/255, green: 247/255, blue: 252/255, alpha: 1)
    case "orange": light = UIColor(red: 252/255, green: 247/255, blue: 240/255, alpha: 1)
    case "pink": light = UIColor(red: 251/255, green: 245/255, blue: 247/255, alpha: 1)
    case "violet": light = UIColor(red: 248/255, green: 245/255, blue: 252/255, alpha: 1)
    case "graphite": light = UIColor(red: 243/255, green: 245/255, blue: 247/255, alpha: 1)
    case "ember": light = UIColor(red: 250/255, green: 245/255, blue: 237/255, alpha: 1)
    default: light = UIColor(red: 246/255, green: 246/255, blue: 246/255, alpha: 1)
    }
    return UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 5/255, green: 5/255, blue: 5/255, alpha: 1)
            : light
    }
}

@main
struct XiaoMingCalcApp: App {
    @State private var theme = restoredCalculatorTheme()

    private var canvasColor: Color {
        Color(uiColor: calculatorCanvas(theme))
    }

    var body: some Scene {
        WindowGroup {
            CalculatorView(theme: $theme)
                .background(canvasColor.ignoresSafeArea())
                .ignoresSafeArea(.container, edges: .bottom)
                .preferredColorScheme(theme == "samsung-dark" ? .dark : nil)
        }
    }
}

struct CalculatorView: UIViewRepresentable {
    @Binding var theme: String

    func makeCoordinator() -> Coordinator { Coordinator(theme: $theme) }

    func makeUIView(context: Context) -> WKWebView {
        let controller = WKUserContentController()
        controller.add(context.coordinator, name: "haptic")
        controller.add(context.coordinator, name: "saveState")
        controller.add(context.coordinator, name: "copyText")
        controller.add(context.coordinator, name: "themeChanged")
        controller.add(context.coordinator, name: "speakText")
        controller.add(context.coordinator, name: "stopSpeech")
        controller.add(context.coordinator, name: "voiceStart")
        controller.add(context.coordinator, name: "voiceStop")
        controller.add(context.coordinator, name: "voiceResetSegment")

        if let saved = UserDefaults.standard.string(forKey: "calculatorState"),
           let data = try? JSONSerialization.data(withJSONObject: saved, options: .fragmentsAllowed),
           let literal = String(data: data, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: "window.__nativeInitialState = \(literal);", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        if let metricsData = try? JSONSerialization.data(withJSONObject: physicalScreenMetrics()),
           let metricsJSON = String(data: metricsData, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: "window.__nativeScreenMetrics = \(metricsJSON);", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }

        let configuration = WKWebViewConfiguration()
        configuration.userContentController = controller
        configuration.websiteDataStore = .default()
        let view = WKWebView(frame: .zero, configuration: configuration)
        context.coordinator.webView = view
        view.isOpaque = false
        view.backgroundColor = calculatorCanvas(theme)
        view.scrollView.backgroundColor = view.backgroundColor
        view.scrollView.isScrollEnabled = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.allowsBackForwardNavigationGestures = false
        view.allowsLinkPreview = false
        if let url = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web") {
            view.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        return view
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        let color = calculatorCanvas(theme)
        uiView.backgroundColor = color
        uiView.scrollView.backgroundColor = color
    }

    final class Coordinator: NSObject, WKScriptMessageHandler, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
        private var theme: Binding<String>
        weak var webView: WKWebView?
        private let synthesizer = AVSpeechSynthesizer()
        private var audioPlayer: AVAudioPlayer?
        private var clipQueue: [URL] = []

        // Echo gate: mute mic feed to SFSpeechRecognizer while calculator is speaking results aloud
        private let stateLock = NSLock()
        private var isSpeakingOutput = false
        private var echoReleaseWorkItem: DispatchWorkItem?

        // Native Speech Recognition state (created fresh per session to avoid AVAudioEngine format crashes)
        private var speechRecognizer: SFSpeechRecognizer?
        private var audioEngine: AVAudioEngine?
        private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
        private var recognitionTask: SFSpeechRecognitionTask?
        private var isVoiceActive = false
        private var isContinuousMode = false
        private var voiceSessionId = 0
        private var voiceRequestToken = 0
        private var lastLevelSentAt: CFAbsoluteTime = 0
        private var autoRotateWorkItem: DispatchWorkItem?
        private var interruptionObserver: NSObjectProtocol?
        private var routeChangeObserver: NSObjectProtocol?

        private let voiceClips = [
            "零": "zero", "一": "one", "二": "two", "三": "three", "四": "four",
            "五": "five", "六": "six", "七": "seven", "八": "eight", "九": "nine",
            "十": "ten", "百": "hundred", "千": "thousand", "万": "ten_thousand", "亿": "hundred_million",
            "点": "point", "加": "plus", "减": "minus", "乘以": "multiply", "除以": "divide",
            "等于": "equals", "百分比": "percent", "归零": "reset", "清除": "clear", "退位": "backspace"
        ]

        init(theme: Binding<String>) {
            self.theme = theme
            super.init()
            synthesizer.delegate = self
            configurePlaybackSessionIfIdle()
            interruptionObserver = NotificationCenter.default.addObserver(
                forName: AVAudioSession.interruptionNotification,
                object: nil,
                queue: .main
            ) { [weak self] note in
                guard let self, self.isVoiceActive else { return }
                let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
                if raw == AVAudioSession.InterruptionType.began.rawValue {
                    self.stopVoiceRecognition(notifyWeb: true, restorePlayback: true)
                    self.sendVoiceEvent(["type": "error", "message": "语音输入已被系统音频打断"])
                }
            }
            routeChangeObserver = NotificationCenter.default.addObserver(
                forName: .AVAudioEngineConfigurationChange,
                object: nil,
                queue: .main
            ) { [weak self] note in
                guard let self, self.isVoiceActive,
                      let changedEngine = note.object as? AVAudioEngine,
                      changedEngine === self.audioEngine else { return }
                let continuous = self.isContinuousMode
                let currentToken = self.voiceRequestToken
                self.stopVoiceRecognition(notifyWeb: false, restorePlayback: false)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
                    guard let self, currentToken == self.voiceRequestToken else { return }
                    self.beginVoiceEngine(continuous: continuous, token: currentToken)
                }
            }
        }

        deinit {
            if let observer = interruptionObserver { NotificationCenter.default.removeObserver(observer) }
            if let observer = routeChangeObserver { NotificationCenter.default.removeObserver(observer) }
            stopVoiceRecognition(notifyWeb: false, restorePlayback: false)
        }

        private func configurePlaybackSessionIfIdle() {
            guard !isVoiceActive else { return }
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
        }

        private func setSpeakingGate(_ speaking: Bool) {
            echoReleaseWorkItem?.cancel()
            echoReleaseWorkItem = nil
            if speaking {
                stateLock.lock()
                isSpeakingOutput = true
                stateLock.unlock()
            } else {
                let work = DispatchWorkItem { [weak self] in
                    guard let self else { return }
                    self.stateLock.lock()
                    self.isSpeakingOutput = false
                    self.stateLock.unlock()
                }
                echoReleaseWorkItem = work
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.38, execute: work)
            }
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            if message.name == "haptic" {
                let style: UIImpactFeedbackGenerator.FeedbackStyle = (message.body as? String) == "medium" ? .medium : .light
                UIImpactFeedbackGenerator(style: style).impactOccurred()
            } else if message.name == "saveState", let value = message.body as? String {
                UserDefaults.standard.set(value, forKey: "calculatorState")
            } else if message.name == "copyText", let value = message.body as? String {
                UIPasteboard.general.string = value
            } else if message.name == "themeChanged", let theme = message.body as? String {
                DispatchQueue.main.async { self.theme.wrappedValue = theme }
            } else if message.name == "speakText", let payload = message.body as? [String: String],
                      let text = payload["text"], !text.isEmpty {
                speak(text, mode: payload["mode"] ?? "mandarin")
            } else if message.name == "stopSpeech" {
                stopAudio()
            } else if message.name == "voiceStart" {
                let payload = message.body as? [String: Any]
                let mode = payload?["mode"] as? String ?? "continuous"
                startVoiceFlow(continuous: mode == "continuous")
            } else if message.name == "voiceStop" {
                voiceRequestToken += 1
                stopVoiceRecognition(notifyWeb: true, restorePlayback: true)
            } else if message.name == "voiceResetSegment" {
                rotateRecognitionTaskIfActive()
            }
        }

        // MARK: - Voice Recognition Bridge

        private func sendVoiceEvent(_ payload: [String: Any]) {
            guard let data = try? JSONSerialization.data(withJSONObject: payload),
                  let json = String(data: data, encoding: .utf8) else { return }
            DispatchQueue.main.async { [weak self] in
                self?.webView?.evaluateJavaScript("window.__onNativeVoiceEvent && window.__onNativeVoiceEvent(\(json));", completionHandler: nil)
            }
        }

        private func startVoiceFlow(continuous: Bool) {
            assert(Thread.isMainThread)
            stopAudio()
            voiceRequestToken += 1
            let token = voiceRequestToken
            sendVoiceEvent(["type": "state", "state": "starting"])

            requestVoicePermissions { [weak self] granted, errorMessage in
                DispatchQueue.main.async {
                    guard let self, token == self.voiceRequestToken else { return }
                    if !granted {
                        self.sendVoiceEvent(["type": "error", "message": errorMessage ?? "请在系统设置中允许麦克风与语音识别权限"])
                        self.sendVoiceEvent(["type": "state", "state": "stopped"])
                        return
                    }
                    self.beginVoiceEngine(continuous: continuous, token: token)
                }
            }
        }

        private func requestVoicePermissions(completion: @escaping (Bool, String?) -> Void) {
            let checkMic: () -> Void = {
                if #available(iOS 17.0, *) {
                    AVAudioApplication.requestRecordPermission { micGranted in
                        if micGranted {
                            completion(true, nil)
                        } else {
                            completion(false, "未获得麦克风权限，请在“设置 › 三星计算器”中开启麦克风")
                        }
                    }
                } else {
                    AVAudioSession.sharedInstance().requestRecordPermission { micGranted in
                        if micGranted {
                            completion(true, nil)
                        } else {
                            completion(false, "未获得麦克风权限，请在“设置 › 三星计算器”中开启麦克风")
                        }
                    }
                }
            }

            let speechStatus = SFSpeechRecognizer.authorizationStatus()
            switch speechStatus {
            case .authorized:
                checkMic()
            case .notDetermined:
                SFSpeechRecognizer.requestAuthorization { status in
                    if status == .authorized {
                        checkMic()
                    } else {
                        completion(false, "未获得语音识别权限，请在“设置 › 三星计算器”中开启语音识别")
                    }
                }
            default:
                completion(false, "未获得语音识别权限，请在“设置 › 三星计算器”中开启语音识别")
            }
        }

        private func beginVoiceEngine(continuous: Bool, token: Int) {
            guard token == voiceRequestToken else { return }
            // Clean up any previous voice engine synchronously WITHOUT switching AudioSession back to .playback
            stopVoiceRecognition(notifyWeb: false, restorePlayback: false)

            let recognizer = speechRecognizer ?? SFSpeechRecognizer(locale: Locale(identifier: "zh-CN"))
            speechRecognizer = recognizer
            guard let recognizer, recognizer.isAvailable else {
                sendVoiceEvent(["type": "error", "message": "中文语音识别服务暂不可用，请检查网络或系统听写设置"])
                sendVoiceEvent(["type": "state", "state": "stopped"])
                return
            }

            let session = AVAudioSession.sharedInstance()
            do {
                try session.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers, .defaultToSpeaker])
                try session.setActive(true, options: [])
            } catch {
                sendVoiceEvent(["type": "error", "message": "音频输入启动失败：\(error.localizedDescription)"])
                sendVoiceEvent(["type": "state", "state": "stopped"])
                return
            }

            // Create a brand new AVAudioEngine after AVAudioSession is active so hardware input format is always valid
            let engine = AVAudioEngine()
            let inputNode = engine.inputNode
            let inputFormat = inputNode.inputFormat(forBus: 0)
            guard inputFormat.sampleRate > 0, inputFormat.channelCount > 0 else {
                sendVoiceEvent(["type": "error", "message": "未检测到可用麦克风通道，请稍后重试"])
                sendVoiceEvent(["type": "state", "state": "stopped"])
                configurePlaybackSessionIfIdle()
                return
            }

            audioEngine = engine
            isVoiceActive = true
            isContinuousMode = continuous

            // Passing format: nil lets CoreAudio match the bus's live hardware format and avoids ObjC NSException crashes
            inputNode.installTap(onBus: 0, bufferSize: 1024, format: nil) { [weak self] buffer, _ in
                guard let self else { return }
                self.stateLock.lock()
                let speaking = self.isSpeakingOutput
                let req = self.recognitionRequest
                self.stateLock.unlock()
                if !speaking {
                    req?.append(buffer)
                    self.emitAudioLevel(from: buffer)
                }
            }

            engine.prepare()
            do {
                try engine.start()
            } catch {
                stopVoiceRecognition(notifyWeb: false, restorePlayback: true)
                sendVoiceEvent(["type": "error", "message": "麦克风启动失败：\(error.localizedDescription)"])
                sendVoiceEvent(["type": "state", "state": "stopped"])
                return
            }

            startNewRecognitionTask()
            sendVoiceEvent(["type": "state", "state": "listening", "sessionId": voiceSessionId])
        }

        private func startNewRecognitionTask() {
            guard isVoiceActive, let recognizer = speechRecognizer, recognizer.isAvailable else { return }
            autoRotateWorkItem?.cancel()
            autoRotateWorkItem = nil

            recognitionTask?.cancel()
            recognitionTask = nil

            voiceSessionId += 1
            let currentSessionId = voiceSessionId

            let request = SFSpeechAudioBufferRecognitionRequest()
            request.shouldReportPartialResults = true
            request.taskHint = .dictation
            request.contextualStrings = [
                "加", "加上", "减", "减去", "乘", "乘以", "除", "除以",
                "等于", "等于多少", "等于几", "然后", "下一个", "点", "百分之", "括号"
            ]

            stateLock.lock()
            recognitionRequest = request
            stateLock.unlock()

            recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
                guard let self else { return }
                DispatchQueue.main.async {
                    guard self.isVoiceActive, currentSessionId == self.voiceSessionId else { return }
                    if let result {
                        let text = result.bestTranscription.formattedString
                        if result.isFinal {
                            self.sendVoiceEvent(["type": "final", "text": text, "sessionId": currentSessionId])
                            if self.isContinuousMode {
                                self.startNewRecognitionTask()
                                self.sendVoiceEvent(["type": "restarted", "sessionId": self.voiceSessionId])
                            } else {
                                self.stopVoiceRecognition(notifyWeb: true, restorePlayback: true)
                            }
                        } else {
                            self.sendVoiceEvent(["type": "partial", "text": text, "sessionId": currentSessionId])
                        }
                    } else if let error {
                        let nsError = error as NSError
                        if self.isContinuousMode {
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.30) { [weak self] in
                                guard let self, self.isVoiceActive, currentSessionId == self.voiceSessionId else { return }
                                self.startNewRecognitionTask()
                                self.sendVoiceEvent(["type": "restarted", "sessionId": self.voiceSessionId])
                            }
                        } else {
                            if nsError.code != 216 && nsError.code != 1110 && nsError.code != 203 {
                                self.sendVoiceEvent(["type": "error", "message": "未听清楚，请再试一次"])
                            }
                            self.stopVoiceRecognition(notifyWeb: true, restorePlayback: true)
                        }
                    }
                }
            }

            // Proactively rotate before Apple's 60-second recognition task limit in continuous mode
            if isContinuousMode {
                let workItem = DispatchWorkItem { [weak self] in
                    guard let self, self.isVoiceActive, currentSessionId == self.voiceSessionId else { return }
                    self.rotateRecognitionTaskIfActive()
                }
                autoRotateWorkItem = workItem
                DispatchQueue.main.asyncAfter(deadline: .now() + 48.0, execute: workItem)
            }
        }

        private func rotateRecognitionTaskIfActive() {
            DispatchQueue.main.async { [weak self] in
                guard let self, self.isVoiceActive else { return }
                self.stateLock.lock()
                let oldRequest = self.recognitionRequest
                self.recognitionRequest = nil
                self.stateLock.unlock()
                oldRequest?.endAudio()
                self.recognitionTask?.cancel()
                self.recognitionTask = nil
                self.startNewRecognitionTask()
                self.sendVoiceEvent(["type": "restarted", "sessionId": self.voiceSessionId])
            }
        }

        private func stopVoiceRecognition(notifyWeb: Bool, restorePlayback: Bool) {
            autoRotateWorkItem?.cancel()
            autoRotateWorkItem = nil
            isVoiceActive = false
            voiceSessionId += 1

            stateLock.lock()
            let req = recognitionRequest
            recognitionRequest = nil
            stateLock.unlock()
            req?.endAudio()

            recognitionTask?.cancel()
            recognitionTask = nil

            if let engine = audioEngine {
                engine.inputNode.removeTap(onBus: 0)
                if engine.isRunning {
                    engine.stop()
                }
                engine.reset()
                audioEngine = nil
            }

            if restorePlayback {
                try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
            }

            if notifyWeb {
                sendVoiceEvent(["type": "state", "state": "stopped"])
            }
        }

        private func emitAudioLevel(from buffer: AVAudioPCMBuffer) {
            let now = CFAbsoluteTimeGetCurrent()
            guard now - lastLevelSentAt >= 0.09 else { return }
            lastLevelSentAt = now
            guard buffer.format.commonFormat == .pcmFormatFloat32,
                  let channelData = buffer.floatChannelData?[0] else { return }
            let frameLength = Int(buffer.frameLength)
            guard frameLength > 0 else { return }
            var sum: Float = 0
            let step = max(1, frameLength / 128)
            var count = 0
            var i = 0
            while i < frameLength {
                let sample = channelData[i]
                sum += sample * sample
                count += 1
                i += step
            }
            let rms = sqrt(sum / Float(max(1, count)))
            let normalized = min(1.0, max(0.0, Double(rms * 14.0)))
            sendVoiceEvent(["type": "level", "value": normalized])
        }

        // MARK: - Speech Synthesis & Sound Clips

        private func stopAudio() {
            audioPlayer?.stop()
            audioPlayer = nil
            clipQueue.removeAll()
            if synthesizer.isSpeaking { synthesizer.stopSpeaking(at: .immediate) }
            setSpeakingGate(false)
        }

        private func speak(_ text: String, mode: String) {
            stopAudio()
            configurePlaybackSessionIfIdle()
            setSpeakingGate(true)
            if mode == "mandarin", let clips = clipURLs(for: text) {
                clipQueue = clips
                playNextClip()
                return
            }
            let utterance = AVSpeechUtterance(string: text)
            let voices = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == "zh-CN" }
            if mode == "male" { utterance.voice = voices.first(where: { $0.gender == .male }) ?? AVSpeechSynthesisVoice(language: "zh-CN") }
            else if mode == "female" { utterance.voice = voices.first(where: { $0.gender == .female }) ?? AVSpeechSynthesisVoice(language: "zh-CN") }
            else { utterance.voice = AVSpeechSynthesisVoice(language: "zh-CN") }
            switch mode {
            case "male":
                utterance.rate = 0.45
                utterance.pitchMultiplier = 0.78
            case "female":
                utterance.rate = 0.53
                utterance.pitchMultiplier = 1.20
            case "mandarin":
                utterance.rate = 0.56
                utterance.pitchMultiplier = 1.04
            default:
                utterance.rate = 0.50
                utterance.pitchMultiplier = 1.0
            }
            utterance.volume = 1.0
            synthesizer.speak(utterance)
        }

        private func clipURLs(for text: String) -> [URL]? {
            var remaining = text
            var urls: [URL] = []
            let phrases = ["百分比", "乘以", "除以", "等于", "归零", "清除", "退位"]
            while !remaining.isEmpty {
                let token = phrases.first(where: { remaining.hasPrefix($0) }) ?? String(remaining.first!)
                guard let name = voiceClips[token],
                      let url = Bundle.main.url(forResource: name, withExtension: "wav", subdirectory: "Web/sounds") else {
                    return nil
                }
                urls.append(url)
                remaining.removeFirst(token.count)
            }
            return urls.isEmpty ? nil : urls
        }

        private func playNextClip() {
            guard !clipQueue.isEmpty else {
                audioPlayer = nil
                setSpeakingGate(false)
                return
            }
            let url = clipQueue.removeFirst()
            do {
                audioPlayer = try AVAudioPlayer(contentsOf: url)
                audioPlayer?.delegate = self
                audioPlayer?.prepareToPlay()
                audioPlayer?.play()
            } catch {
                playNextClip()
            }
        }

        func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
            playNextClip()
        }

        func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
            playNextClip()
        }

        func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
            setSpeakingGate(false)
        }

        func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
            setSpeakingGate(false)
        }
    }
}
