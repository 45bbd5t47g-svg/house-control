import AppKit
import SwiftUI
import HouseCore

/// What the Settings window shows. The app delegate fills it in whenever the window comes up
/// or something it shows changes, and carries out what it asks for.
@MainActor
final class SettingsModel: ObservableObject {
    struct Plan: Identifiable, Hashable {
        let id: String
        let name: String
    }

    struct Connection: Identifiable {
        let id: String
        let name: String
        let symbol: String
        let tint: Color
        let detail: String
        let connected: Bool
    }

    @Published var openAtLogin: LoginItem.State = .off
    @Published var islandShown = false
    @Published var plans: [Plan] = []
    @Published var activePlan = "home"
    @Published var connections: [Connection] = []
    @Published var phones: [String] = []
    @Published var aiLive = false

    var setOpenAtLogin: (Bool) -> Void = { _ in }
    var setIsland: (Bool) -> Void = { _ in }
    var selectPlan: (String) -> Void = { _ in }
    var editHome: () -> Void = {}
    var loadPlan: () -> Void = {}
    var revealPlan: () -> Void = {}
    var openConnection: (String) -> Void = { _ in }
    var pairPhone: () -> Void = {}
    var openAgent: () -> Void = {}
    var stopAgent: () -> Void = {}
    var revealLog: () -> Void = {}
}

/// House Control → Settings… (⌘,): the app's options in one window, the way every Mac app has
/// them. The panel's gear menu and the menu bar icon's right-click menu lead here too.
@MainActor
final class SettingsWindowController: NSWindowController {
    let model = SettingsModel()
    var onShow: (() -> Void)?

    init() {
        let tabs = NSTabViewController()
        tabs.tabStyle = .toolbar
        let panes: [(String, String, AnyView)] = [
            ("Général", "gearshape", AnyView(GeneralPane())),
            ("Maison", "house", AnyView(HomePane())),
            ("Connexions", "point.3.connected.trianglepath.dotted", AnyView(ConnectionsPane())),
            ("Téléphone", "iphone", AnyView(PhonePane())),
            ("Accès IA", "sparkles", AnyView(AgentPane())),
            ("À propos", "info.circle", AnyView(AboutPane())),
        ]
        for (title, symbol, view) in panes {
            let host = NSHostingController(rootView: view.environmentObject(model))
            host.sizingOptions = .preferredContentSize
            host.title = title // the tab controller names the window after the pane on show
            let item = NSTabViewItem(viewController: host)
            item.label = title
            item.image = NSImage(systemSymbolName: symbol, accessibilityDescription: title)
            tabs.addTabViewItem(item)
        }
        let window = NSWindow(contentViewController: tabs)
        window.styleMask = [.titled, .closable]
        window.isReleasedWhenClosed = false
        window.setFrameAutosaveName("HouseControlSettings")
        super.init(window: window)
    }

    /// The window as a PNG, drawn without the screen (HOUSE_SNAPSHOT_DIR).
    func snapshot(to url: URL) {
        guard let view = window?.contentView?.superview ?? window?.contentView,
              let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { return }
        view.cacheDisplay(in: view.bounds, to: rep)
        try? rep.representation(using: .png, properties: [:])?.write(to: url)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    func show(pane: String? = nil) {
        onShow?()
        if let pane, let tabs = window?.contentViewController as? NSTabViewController,
           let index = tabs.tabViewItems.firstIndex(where: { $0.label == pane }) {
            tabs.selectedTabViewItemIndex = index
        }
        NSApp.activate(ignoringOtherApps: true)
        if window?.isVisible != true { window?.center() }
        showWindow(nil)
        window?.makeKeyAndOrderFront(nil)
    }
}

// MARK: - Panes

/// One pane: a grouped form of a fixed width, the height of what is in it.
private struct Pane<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        Form { content }
            .formStyle(.grouped)
            .scrollDisabled(true)
            .frame(width: 500)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private struct GeneralPane: View {
    @EnvironmentObject var model: SettingsModel

    var body: some View {
        Pane {
            Section {
                Toggle("Ouvrir à la connexion", isOn: Binding(get: { model.openAtLogin == .on }, set: model.setOpenAtLogin))
                if model.openAtLogin == .needsApproval {
                    LabeledContent {
                        Button("Ouvrir les éléments d’ouverture…") { model.setOpenAtLogin(true) }
                    } label: {
                        Text("En attente de votre accord dans Réglages Système → Général → Ouverture.")
                            .foregroundStyle(.secondary)
                    }
                }
            } footer: {
                Footnote("House Control démarre avec votre Mac et attend dans la barre des menus.")
            }
            Section {
                Toggle("Afficher l’île", isOn: Binding(get: { model.islandShown }, set: model.setIsland))
            } footer: {
                Footnote("Les lampes allumées, la clim et les scènes d’un coup d’œil, au milieu de la barre des menus. Cliquez dessus pour l’ouvrir.")
            }
            Section("Prise en main") {
                Tip(symbol: "cursorarrow.click", text: "Cliquez sur la maison dans la barre des menus pour ouvrir le panneau.")
                Tip(symbol: "contextualmenu.and.cursorarrow", text: "Clic droit dessus pour le menu : éditeur, jumelage du téléphone, accès IA.")
                Tip(symbol: "command", text: "⌘, ouvre ces réglages depuis n’importe quelle fenêtre de House Control.")
            }
        }
    }
}

private struct HomePane: View {
    @EnvironmentObject var model: SettingsModel

    var body: some View {
        Pane {
            Section {
                Picker("Plan", selection: Binding(get: { model.activePlan }, set: model.selectPlan)) {
                    ForEach(model.plans) { Text($0.name).tag($0.id) }
                }
                .pickerStyle(.radioGroup)
            } footer: {
                Footnote("Dessinez votre maison dans l’éditeur, ou chargez un fichier de plan. Les démos sont simulées : rien de réel ne s’allume.")
            }
            Section {
                ActionRow(symbol: "pencil.and.ruler", title: "Modifier la maison…", detail: "Pièces, lampes, climatiseurs, meubles et scènes", action: model.editHome)
                ActionRow(symbol: "square.and.arrow.down", title: "Charger un plan…", detail: "Un fichier de plan venant d’un autre Mac ou d’une sauvegarde", action: model.loadPlan)
                ActionRow(symbol: "folder", title: "Afficher le fichier du plan", detail: "Le plan au format JSON, dans le Finder", action: model.revealPlan)
            }
        }
    }
}

private struct ConnectionsPane: View {
    @EnvironmentObject var model: SettingsModel

    var body: some View {
        Pane {
            Section {
                ForEach(model.connections) { connection in
                    LabeledContent {
                        Button(connection.connected ? "Gérer…" : "Connecter…") { model.openConnection(connection.id) }
                    } label: {
                        HStack(spacing: 10) {
                            Badge(symbol: connection.symbol, tint: connection.tint)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(connection.name)
                                HStack(spacing: 5) {
                                    Circle().fill(connection.connected ? Color.green : Color.secondary.opacity(0.5))
                                        .frame(width: 6, height: 6)
                                    Text(connection.detail).foregroundStyle(.secondary).font(.callout)
                                }
                            }
                        }
                    }
                }
            } footer: {
                Footnote("Les connexions se configurent dans l’éditeur, où vous reliez aussi chaque lampe et chaque climatiseur à son appareil réel. Home Assistant et Hue sont partagés avec un téléphone jumelé.")
            }
        }
    }
}

private struct PhonePane: View {
    @EnvironmentObject var model: SettingsModel

    var body: some View {
        Pane {
            Section {
                if model.phones.isEmpty {
                    Label("Aucun téléphone n’est connecté pour l’instant", systemImage: "iphone.slash").foregroundStyle(.secondary)
                } else {
                    ForEach(model.phones, id: \.self) { phone in
                        Label { Text(phone) } icon: { Image(systemName: "iphone").foregroundStyle(.green) }
                    }
                }
                ActionRow(symbol: "qrcode", title: "Jumeler un téléphone…", detail: "Affiche le code à scanner avec House Control sur un téléphone Android ou un iPhone", action: model.pairPhone)
            } footer: {
                Footnote("Une fois jumelé, le téléphone reçoit ce plan et ses connexions, et les garde synchronisés avec le Mac, quel que soit celui que vous modifiez. Un téléphone reste connecté tant que son app est ouverte.")
            }
        }
    }
}

private struct AgentPane: View {
    @EnvironmentObject var model: SettingsModel

    var body: some View {
        Pane {
            Section {
                LabeledContent {
                    if model.aiLive { Button("Arrêter", role: .destructive, action: model.stopAgent) }
                } label: {
                    HStack(spacing: 10) {
                        Badge(symbol: "sparkles", tint: .purple)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Accès IA")
                            Text(model.aiLive ? "Actif : un assistant peut piloter votre maison" : "Désactivé")
                                .foregroundStyle(model.aiLive ? .green : .secondary).font(.callout)
                        }
                    }
                }
                ActionRow(symbol: "link", title: "Ouvrir l’accès IA…", detail: "Le lien et ce qu’un assistant peut faire", action: model.openAgent)
            } footer: {
                Footnote("Un lien privé qui permet à un assistant IA comme Claude ou ChatGPT de voir et de piloter votre maison, dans les limites que vous choisissez. Il prend fin quand vous l’arrêtez ou quittez House Control.")
            }
        }
    }
}

private struct AboutPane: View {
    @EnvironmentObject var model: SettingsModel
    private let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
    private let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? ""

    var body: some View {
        Pane {
            Section {
                HStack(spacing: 14) {
                    Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 56, height: 56)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("House Control").font(.title3.weight(.semibold))
                        Text(version.isEmpty ? "Version de développement" : "Version \(version)\(build.isEmpty || build == version ? "" : " (\(build))")")
                            .foregroundStyle(.secondary)
                        Text("Votre maison en 3D, en direct, dans la barre des menus.").foregroundStyle(.secondary).font(.callout)
                    }
                }
                .padding(.vertical, 4)
            }
            Section {
                LinkRow(symbol: "globe", title: "Site web", url: About.website)
                LinkRow(symbol: "questionmark.circle", title: "Assistance", url: About.support)
                LinkRow(symbol: "hand.raised", title: "Politique de confidentialité", url: About.privacy)
                LinkRow(symbol: "shippingbox", title: "Code source", url: About.source)
                LinkRow(symbol: "at", title: "\(About.developer) sur X", url: About.x)
            }
            Section {
                ActionRow(symbol: "doc.text.magnifyingglass", title: "Afficher le journal des appareils", detail: "Ce qui a été envoyé à vos appareils, pour signaler un bug", action: model.revealLog)
            }
        }
    }
}

// MARK: - Pieces

private struct Footnote: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
    }
}

private struct Badge: View {
    let symbol: String
    let tint: Color

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: 26, height: 26)
            .background(tint.gradient, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
    }
}

private struct Tip: View {
    let symbol: String
    let text: String

    var body: some View {
        Label { Text(text) } icon: { Image(systemName: symbol).foregroundStyle(.secondary) }
    }
}

/// A row that does something: a title and what it is for, and the whole row is the button.
private struct ActionRow: View {
    let symbol: String
    let title: String
    let detail: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: symbol).frame(width: 20).foregroundStyle(Color.accentColor)
                VStack(alignment: .leading, spacing: 1) {
                    Text(title)
                    Text(detail).font(.callout).foregroundStyle(.secondary)
                }
                Spacer()
                Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.tertiary)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

private struct LinkRow: View {
    let symbol: String
    let title: String
    let url: URL

    var body: some View {
        Link(destination: url) {
            HStack(spacing: 10) {
                Image(systemName: symbol).frame(width: 20).foregroundStyle(.secondary)
                Text(title).foregroundStyle(.primary)
                Spacer()
                Image(systemName: "arrow.up.right").font(.caption.weight(.semibold)).foregroundStyle(.tertiary)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
