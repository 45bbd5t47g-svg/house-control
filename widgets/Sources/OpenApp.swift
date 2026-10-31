#if os(iOS)
import AppIntents
import Foundation

// Opening the app from a control (Control Center, the Lock Screen, the Action button) and from
// Shortcuts. This file is part of the app as well as of the widget extension: an intent that
// opens the app has to be known to both, and the system runs it in the app.

/// Where the app opens.
enum AppScreen: String, AppEnum {
    case home, editor, settings

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Écran"
    static let caseDisplayRepresentations: [AppScreen: DisplayRepresentation] = [
        .home: DisplayRepresentation(title: "Maison", subtitle: "La maison en 3D", image: .init(systemName: "house.fill")),
        .editor: DisplayRepresentation(title: "Plan", subtitle: "L’éditeur", image: .init(systemName: "pencil.and.ruler.fill")),
        .settings: DisplayRepresentation(title: "Réglages", subtitle: "Connexions, synchro, actions rapides", image: .init(systemName: "gearshape.fill")),
    ]

    var symbol: String {
        switch self {
        case .home: "house.fill"
        case .editor: "pencil.and.ruler.fill"
        case .settings: "gearshape.fill"
        }
    }
}

/// Hands the screen an intent asks for to the app. The intent runs in the app's own process
/// (`openAppWhenRun`), so the app's model takes it from here; one that comes before the model
/// is ready waits in `pending`.
@MainActor
enum OpenAppRouter {
    static var handler: ((AppScreen) -> Void)? {
        didSet {
            guard let handler, let screen = pending else { return }
            pending = nil
            handler(screen)
        }
    }
    static var pending: AppScreen?

    static func open(_ screen: AppScreen) {
        if let handler { handler(screen) } else { pending = screen }
    }
}

@available(iOS 18.0, *)
struct OpenHouseControlIntent: AppIntent {
    static let title: LocalizedStringResource = "Ouvrir House Control"
    static let description = IntentDescription("Ouvre House Control sur la maison, l’éditeur de plan ou les réglages.")
    static let openAppWhenRun = true

    @Parameter(title: "Écran", default: .home) var screen: AppScreen

    init() {}
    init(screen: AppScreen) { self.screen = screen }

    static var parameterSummary: some ParameterSummary { Summary("Ouvrir House Control sur \(\.$screen)") }

    @MainActor
    func perform() async throws -> some IntentResult {
        OpenAppRouter.open(screen)
        return .result()
    }
}
#endif
