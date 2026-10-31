import SwiftUI

/// Shown once, over the demo home that is already running behind it.
struct WelcomeView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        // A short screen (iPhone Duo closed) drops the icon and tightens up; one shorter still
        // (iPhone Duo open in landscape) scrolls what does not fit.
        ViewThatFits(in: .vertical) {
            content(compact: false)
            content(compact: true)
            ScrollView { content(compact: true) }
        }
        .presentationDetents([.large])
        .presentationBackground(Theme.background)
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.dark)
        .interactiveDismissDisabled(false)
        .onDisappear { UserDefaults.standard.set(true, forKey: "welcomed") }
    }

    private func content(compact: Bool) -> some View {
        VStack(spacing: 0) {
            if !compact {
                Image(systemName: "house.fill")
                    .font(.system(size: 34, weight: .semibold))
                    .foregroundStyle(Color(red: 1, green: 0.95, blue: 0.86))
                    .frame(width: 76, height: 76)
                    .background(
                        LinearGradient(colors: [Color(red: 0.36, green: 0.24, blue: 0.52), Color(red: 0.13, green: 0.16, blue: 0.36), Color(red: 0.05, green: 0.07, blue: 0.16)],
                                       startPoint: .top, endPoint: .bottom),
                        in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .shadow(color: Theme.warm.opacity(0.45), radius: 22)
                    .padding(.top, 44)
                    .accessibilityHidden(true)
            }

            Text("Bienvenue dans House Control")
                .font(.system(size: 27, weight: .bold))
                .foregroundStyle(Theme.text)
                .multilineTextAlignment(.center)
                .padding(.top, compact ? 34 : 20)
            Text("Votre maison en 3D, en direct, dans votre poche.")
                .font(.system(size: 16))
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
                .padding(.top, 6)

            VStack(alignment: .leading, spacing: compact ? 20 : 26) {
                feature("hand.tap.fill", Theme.warm, "Touchez une lampe, glissez pour tamiser",
                        "Lumières, couleurs, climatiseurs et scènes, directement sur le plan.")
                feature("pencil.and.ruler.fill", Theme.accent, "Dessinez-la ici ou sur votre ordinateur",
                        "Pièces, lampes et climatiseurs, sur cet iPhone. Jumelez un Mac ou un PC quand vous voulez : les deux restent synchronisés.")
                feature("lightbulb.2.fill", Theme.green, "Vos vrais appareils",
                        AppModel.includesSmartLife
                            ? "Smart Life, Home Assistant, Philips Hue et Apple Home. Tant que vous n’en connectez aucun, tout est simulé."
                            : "Home Assistant, Philips Hue et Apple Home. Tant que vous n’en connectez aucun, tout est simulé.")
            }
            .padding(.horizontal, 6)
            .padding(.vertical, compact ? 20 : 28)
            .frame(maxHeight: .infinity)

            Button { model.finishWelcome(.setUpHere) } label: { Label("Configurer ma maison", systemImage: "house.fill") }
                .buttonStyle(PrimaryButtonStyle())
            Button { model.finishWelcome(.pair) } label: { Label("Jumeler avec un Mac ou un PC", systemImage: "laptopcomputer.and.iphone") }
                .buttonStyle(SecondaryButtonStyle())
                .padding(.top, 10)
            Button("Explorer la maison de démo") { model.finishWelcome(.demo) }
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(Theme.muted)
                .frame(minHeight: 50)
                .padding(.top, 4)
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 10)
        .readableWidth(520)
    }

    private func feature(_ symbol: String, _ tint: Color, _ title: String, _ detail: String) -> some View {
        HStack(alignment: .top, spacing: 16) {
            IconBadge(symbol: symbol, tint: tint, size: 44)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.text)
                Text(detail)
                    .font(.system(size: 14.5))
                    .foregroundStyle(Theme.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
