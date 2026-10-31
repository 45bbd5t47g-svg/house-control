import SwiftUI
import UniformTypeIdentifiers
import HouseCore

/// Which home is shown, the link to the Mac and the Smart Life account.
struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var importing = false
    @State private var problem: String?
    @State private var confirmUnpair = false
    @State private var confirmSignOut = false
    @State private var newHome = false

    var body: some View {
        @Bindable var model = model
        NavigationStack(path: $model.settingsPath) {
            ScrollView {
                VStack(spacing: 30) {
                    homeSection
                    shortcutsSection
                    macSection
                    #if SMART_LIFE
                    smartLifeSection
                    #endif
                    connectionsSection
                    aboutSection
                }
                .padding(.horizontal, 18)
                .padding(.top, 8)
                .padding(.bottom, 32)
                .readableWidth()
            }
            .background(Theme.background)
            .navigationTitle("Réglages")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Theme.background, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("OK") { dismiss() }.fontWeight(.semibold)
                }
            }
            .navigationDestination(for: SettingsRoute.self) { route in
                switch route {
                case .pairing: PairingView()
                #if SMART_LIFE
                case .smartLife: SmartLifeView()
                #else
                case .smartLife: EmptyView()
                #endif
                case .quickActions: QuickActionsView()
                case .homeAssistant: HomeAssistantView()
                case .hue: HueView()
                case .devices: DevicesView()
                }
            }
        }
        .presentationBackground(Theme.background)
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.dark)
        .sheet(isPresented: $newHome) { NewHomeView() }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
            do { try model.importPlan(from: try result.get()) }
            catch { problem = error.localizedDescription }
        }
        .alert("Impossible d’ouvrir ce plan", isPresented: Binding(get: { problem != nil }, set: { if !$0 { problem = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(problem ?? "") }
    }

    // MARK: - Home

    private var homeSection: some View {
        VStack(spacing: 10) {
            SectionTitle("Maison")
            Card {
                if model.hasCustomPlan {
                    planRow("custom", name: model.customPlanName ?? "Ma maison", detail: customPlanDetail, symbol: "house.fill", tint: Theme.warm)
                    RowDivider()
                }
                planRow("home", name: "Appartement", detail: "Démo · 5 pièces, appareils simulés", symbol: "building.2.fill", tint: Theme.accent)
                RowDivider()
                planRow("studio", name: "Studio", detail: "Démo · 3 pièces, appareils simulés", symbol: "square.split.bottomrightquarter.fill", tint: Theme.accent)
            }
            Card {
                Button { model.openEditor() } label: {
                    linkRow(symbol: "pencil.and.ruler.fill", tint: Theme.accent, title: "Modifier le plan",
                            detail: "Pièces, lampes, climatiseurs, meubles")
                }
                .buttonStyle(RowButtonStyle())
                RowDivider()
                NavigationLink(value: SettingsRoute.devices) {
                    linkRow(symbol: "link", tint: Theme.green, title: "Appareils",
                            detail: model.linkedDevices == 0 ? "Reliez le plan à vos vrais appareils"
                                : "\(model.linkedDevices) \(model.linkedDevices > 1 ? "reliés" : "relié") à des appareils réels")
                }
                .buttonStyle(RowButtonStyle())
            }
            HStack(spacing: 10) {
                Button { newHome = true } label: { Label("Nouvelle maison", systemImage: "plus") }
                    .buttonStyle(SecondaryButtonStyle())
                Button { importing = true } label: { Label("Importer un fichier", systemImage: "square.and.arrow.down") }
                    .buttonStyle(SecondaryButtonStyle())
            }
            if !model.hasCustomPlan {
                footnote("Créez votre maison ici, ou jumelez l’app avec House Control sur un Mac ou un PC : la maison dessinée là-bas arrive toute seule.")
            }
        }
    }

    private func linkRow(symbol: String, tint: Color, title: String, detail: String) -> some View {
        HStack(spacing: 14) {
            IconBadge(symbol: symbol, tint: tint)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                Text(detail).font(.system(size: 13.5)).foregroundStyle(Theme.muted).lineLimit(1)
            }
            Spacer(minLength: 8)
            Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.faint)
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 66)
        .contentShape(Rectangle())
    }

    private var customPlanDetail: String {
        let devices = model.linkedDevices == 0 ? "Aucun appareil réel relié"
            : "\(model.linkedDevices) appareil\(model.linkedDevices > 1 ? "s réels reliés" : " réel relié")"
        return model.activePlan == "custom" ? devices : "Votre maison"
    }

    private func planRow(_ id: String, name: String, detail: String, symbol: String, tint: Color) -> some View {
        Button { model.selectPlan(id) } label: {
            HStack(spacing: 14) {
                IconBadge(symbol: symbol, tint: tint)
                VStack(alignment: .leading, spacing: 2) {
                    Text(name).font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                    Text(detail).font(.system(size: 13.5)).foregroundStyle(Theme.muted)
                }
                Spacer(minLength: 8)
                Image(systemName: model.activePlan == id ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22))
                    .foregroundStyle(model.activePlan == id ? Theme.accent : Theme.faint)
                    .contentTransition(.symbolEffect(.replace))
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 66)
        }
        .buttonStyle(RowButtonStyle())
        .accessibilityAddTraits(model.activePlan == id ? .isSelected : [])
    }

    // MARK: - Quick actions

    private var shortcutsSection: some View {
        VStack(spacing: 10) {
            SectionTitle("Raccourcis")
            Card {
                NavigationLink(value: SettingsRoute.quickActions) {
                    HStack(spacing: 14) {
                        IconBadge(symbol: "hand.tap.fill", tint: Theme.warm)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Actions rapides").font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                            Text(quickActionsDetail).font(.system(size: 13.5)).foregroundStyle(Theme.muted).lineLimit(1)
                        }
                        Spacer(minLength: 8)
                        Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.faint)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 66)
                }
                .buttonStyle(RowButtonStyle())
            }
            footnote("Maintenez le doigt sur l’icône de l’app pour les voir. Les widgets et les boutons du centre de contrôle s’ajoutent depuis l’écran d’accueil et le centre de contrôle.")
        }
    }

    private var quickActionsDetail: String {
        let names = model.quickActions.chosen.compactMap(model.quickActions.lookup).map(\.title)
        return names.isEmpty ? "Aucune" : names.joined(separator: " · ")
    }

    // MARK: - Mac

    private var macSection: some View {
        VStack(spacing: 10) {
            SectionTitle("Mac ou PC")
            if let name = model.macName {
                Card {
                    HStack(spacing: 14) {
                        IconBadge(symbol: "laptopcomputer", tint: Theme.accent)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(name).font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                            HStack(spacing: 7) {
                                StatusDot(color: syncColor, pulsing: syncPulsing)
                                Text(syncText).font(.system(size: 13.5)).foregroundStyle(Theme.muted)
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 70)
                    if case .failed(let reason) = model.syncStatus {
                        RowDivider()
                        Text(reason)
                            .font(.system(size: 13.5))
                            .foregroundStyle(Theme.red)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(14)
                    }
                }
                HStack(spacing: 10) {
                    Button { model.syncNow() } label: { Label("Synchroniser", systemImage: "arrow.triangle.2.circlepath") }
                        .buttonStyle(SecondaryButtonStyle())
                    Button { confirmUnpair = true } label: { Text("Dissocier") }
                        .buttonStyle(SecondaryButtonStyle(tint: Theme.red))
                        .frame(maxWidth: 120)
                }
                .confirmationDialog("Dissocier de \(name) ?", isPresented: $confirmUnpair, titleVisibility: .visible) {
                    Button("Dissocier", role: .destructive) { model.unpair() }
                } message: {
                    Text("Le plan reste sur cet iPhone mais ne suit plus l’ordinateur.")
                }
                footnote("Ce qui est enregistré sur l’un arrive sur l’autre tant que les deux sont sur le même Wi-Fi : le plan, les liens vers les appareils, Home Assistant et Hue.")
            } else {
                Card(padding: 16) {
                    HStack(alignment: .top, spacing: 14) {
                        IconBadge(symbol: "laptopcomputer.and.iphone", tint: Theme.accent)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Facultatif : un Mac ou un PC").font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                            Text("Jumelez l’app avec House Control sur un Mac ou un PC : votre maison — pièces, lampes, liens vers les appareils, connexions — reste identique des deux côtés, quel que soit celui que vous modifiez.")
                                .font(.system(size: 14))
                                .foregroundStyle(Theme.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                NavigationLink(value: SettingsRoute.pairing) {
                    Label("Jumeler avec un Mac ou un PC", systemImage: "qrcode.viewfinder")
                }
                .buttonStyle(PrimaryButtonStyle())
            }
        }
    }

    private var syncColor: Color {
        switch model.syncStatus {
        case .connected: Theme.green
        case .failed: Theme.red
        default: Theme.warm
        }
    }

    private var syncPulsing: Bool {
        switch model.syncStatus {
        case .searching, .connecting: true
        default: false
        }
    }

    private var syncText: String {
        switch model.syncStatus {
        case .connected: return "Connecté · à jour"
        case .connecting: return "Connexion…"
        case .failed: return "Pas de synchronisation"
        default:
            guard let last = model.lastSync else { return "Recherche sur ce Wi-Fi…" }
            return "Dernière synchronisation \(last.formatted(.relative(presentation: .named)))"
        }
    }

    // MARK: - Smart Life

    #if SMART_LIFE
    private var smartLifeSection: some View {
        VStack(spacing: 10) {
            SectionTitle("Smart Life")
            if model.smartLifeConnected {
                Card {
                    HStack(spacing: 14) {
                        IconBadge(symbol: "checkmark.seal.fill", tint: Theme.green)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(model.smartLifeAccount.isEmpty ? "Connecté" : model.smartLifeAccount)
                                .font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                                .lineLimit(1)
                            Text(model.linkedDevices == 0 ? "Aucun appareil relié dans ce plan"
                                 : "Pilote \(model.linkedDevices) appareil\(model.linkedDevices > 1 ? "s" : "")")
                                .font(.system(size: 13.5)).foregroundStyle(Theme.muted)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 70)
                }
                Button { confirmSignOut = true } label: { Text("Se déconnecter") }
                    .buttonStyle(SecondaryButtonStyle(tint: Theme.red))
                    .confirmationDialog("Se déconnecter de Smart Life ?", isPresented: $confirmSignOut, titleVisibility: .visible) {
                        Button("Se déconnecter", role: .destructive) { model.signOut() }
                    } message: {
                        Text("Les lumières et les climatiseurs redeviennent simulés sur cet iPhone.")
                    }
            } else {
                Card(padding: 16) {
                    HStack(alignment: .top, spacing: 14) {
                        IconBadge(symbol: "lightbulb.2.fill", tint: Theme.warm)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Non connecté").font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                            Text("Connectez-vous avec votre compte Smart Life ou Tuya Smart : les lampes et les climatiseurs de votre plan qui y sont reliés deviennent les vrais.")
                                .font(.system(size: 14))
                                .foregroundStyle(Theme.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                NavigationLink(value: SettingsRoute.smartLife) {
                    Label("Connecter Smart Life", systemImage: "link")
                }
                .buttonStyle(SecondaryButtonStyle())
            }
        }
    }
    #endif

    // MARK: - Home Assistant, Hue, Apple Home

    private var connectionsSection: some View {
        VStack(spacing: 10) {
            SectionTitle(AppModel.includesSmartLife ? "Autres connexions" : "Connexions")
            Card {
                NavigationLink(value: SettingsRoute.homeAssistant) {
                    serviceRow(symbol: "server.rack", tint: ConnectionLook.homeAssistant, title: "Home Assistant",
                               detail: model.homeAssistantName ?? "Connectez votre serveur", on: model.homeAssistantName != nil)
                }
                .buttonStyle(RowButtonStyle())
                RowDivider()
                NavigationLink(value: SettingsRoute.hue) {
                    serviceRow(symbol: "lightbulb.led.fill", tint: ConnectionLook.hue, title: "Philips Hue",
                               detail: model.hueName ?? "Jumelez votre pont Hue", on: model.hueName != nil)
                }
                .buttonStyle(RowButtonStyle())
                RowDivider()
                homeKitRow
            }
            footnote(homeKitFootnote)
        }
    }

    private func serviceRow(symbol: String, tint: Color, title: String, detail: String, on: Bool) -> some View {
        HStack(spacing: 14) {
            IconBadge(symbol: symbol, tint: tint)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                HStack(spacing: 7) {
                    if on { StatusDot(color: Theme.green, pulsing: false) }
                    Text(detail).font(.system(size: 13.5)).foregroundStyle(Theme.muted).lineLimit(2)
                }
            }
            Spacer(minLength: 8)
            Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.faint)
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 70)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private var homeKitRow: some View {
        HStack(spacing: 14) {
            IconBadge(symbol: "homekit", tint: Color(red: 1, green: 0.7, blue: 0.25))
            VStack(alignment: .leading, spacing: 3) {
                Text("Apple Home").font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                HStack(spacing: 7) {
                    if case .ready = model.homeKit { StatusDot(color: Theme.green, pulsing: false) }
                    Text(homeKitDetail).font(.system(size: 13.5)).foregroundStyle(Theme.muted).lineLimit(2)
                }
            }
            Spacer(minLength: 8)
            switch model.homeKit {
            case .off:
                Button("Connecter") { model.connectHomeKit() }.buttonStyle(PillButtonStyle())
            case .waiting:
                ProgressView().tint(Theme.muted)
            case .denied:
                Button("Autoriser") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }.buttonStyle(PillButtonStyle())
            case .ready:
                Button("Désactiver") { model.disconnectHomeKit() }.buttonStyle(PillButtonStyle(tint: Theme.muted))
            }
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 70)
        .animation(.snappy, value: model.homeKit)
    }

    private var homeKitDetail: String {
        switch model.homeKit {
        case .off: return "Lampes, climatiseurs et capteurs de l’app Maison"
        case .waiting: return "Ouverture de vos maisons…"
        case .denied: return "Non autorisé. Activez House Control dans Réglages → Confidentialité et sécurité → HomeKit"
        case .ready(let homes, let accessories):
            if homes.isEmpty { return "Aucune maison pour l’instant. Créez-en une dans l’app Maison" }
            return "\(accessories) accessoire\(accessories > 1 ? "s" : "") · \(homes.joined(separator: ", "))"
        }
    }

    private var homeKitFootnote: String {
        if case .ready = model.homeKit, model.macName != nil {
            return "Cet iPhone pilote vos appareils Apple Home ; l’ordinateur jumelé les liste pour son éditeur, mais seule l’app iPhone peut utiliser HomeKit."
        }
        return "Home Assistant et Hue, configurés ici ou sur l’ordinateur jumelé, fonctionnent sur les deux, partagés par votre liaison chiffrée."
    }

    // MARK: - About

    private var aboutSection: some View {
        VStack(spacing: 10) {
            SectionTitle("À propos")
            Card {
                infoRow("Version", value: version)
                RowDivider().padding(.leading, -52)
                infoRow("Confidentialité", value: "Aucun compte, aucune statistique")
            }
            footnote(AppModel.includesSmartLife
                ? "House Control ne parle qu’à vos propres appareils : les serveurs de Tuya pour Smart Life, votre Home Assistant, votre pont Hue, Apple Home et l’ordinateur jumelé. Rien d’autre ne quitte cet iPhone."
                : "House Control ne parle qu’à vos propres appareils : votre Home Assistant, votre pont Hue, Apple Home et l’ordinateur jumelé. Rien d’autre ne quitte cet iPhone.")
            Card {
                webRow(About.website, symbol: "globe", tint: Theme.accent, title: "Site web", detail: "Fonctionnalités, aide et app Mac")
                RowDivider()
                webRow(About.privacy, symbol: "hand.raised.fill", tint: Theme.green, title: "Politique de confidentialité", detail: "Rien n’est collecté")
                RowDivider()
                webRow(About.support, symbol: "questionmark.circle.fill", tint: Theme.warm, title: "Assistance", detail: "Questions et problèmes")
            }
            SectionTitle("Développeur").padding(.top, 20)
            Card {
                webRow(About.x, symbol: "at", tint: Theme.text, title: "\(About.developer) sur X", detail: "@0xProbabillity")
                RowDivider()
                webRow(About.github, symbol: "chevron.left.forwardslash.chevron.right", tint: Theme.text,
                       title: "\(About.developer) sur GitHub", detail: "github.com/0xProbabillity")
                RowDivider()
                webRow(About.source, symbol: "shippingbox.fill", tint: Theme.text, title: "Code source", detail: "House Control est open source")
            }
        }
    }

    private var version: String {
        let info = Bundle.main.infoDictionary
        return "\(info?["CFBundleShortVersionString"] as? String ?? "–") (\(info?["CFBundleVersion"] as? String ?? "–"))"
    }

    private func infoRow(_ title: String, value: String) -> some View {
        HStack {
            Text(title).font(.system(size: 16)).foregroundStyle(Theme.text)
            Spacer()
            Text(value).font(.system(size: 15)).foregroundStyle(Theme.muted)
        }
        .padding(.horizontal, 16)
        .frame(minHeight: 52)
    }

    /// A row that opens a web page in the browser.
    private func webRow(_ url: URL, symbol: String, tint: Color, title: String, detail: String) -> some View {
        Link(destination: url) {
            HStack(spacing: 14) {
                IconBadge(symbol: symbol, tint: tint)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                    Text(detail).font(.system(size: 13.5)).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer(minLength: 8)
                Image(systemName: "arrow.up.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.faint)
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 66)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowButtonStyle())
        .accessibilityHint("S’ouvre dans Safari")
    }

    private func footnote(_ text: String) -> some View {
        Text(text)
            .font(.system(size: 13))
            .foregroundStyle(Theme.faint)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 6)
            .fixedSize(horizontal: false, vertical: true)
    }
}
