import SwiftUI

/// Starts the user's own home on this phone: a name and something to start drawing from.
struct NewHomeView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var name = "Ma maison"
    @State private var template: String? = nil
    @State private var confirmReplace = false
    @FocusState private var typing: Bool

    private let templates: [(id: String?, title: String, detail: String, symbol: String)] = [
        (nil, "Une pièce", "Dessinez le reste vous-même, ou ajoutez-y vos appareils", "square.dashed"),
        ("studio", "Disposition studio", "3 pièces meublées, à adapter", "square.split.bottomrightquarter.fill"),
        ("home", "Disposition appartement", "5 pièces meublées, à adapter", "building.2.fill"),
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 26) {
                    VStack(spacing: 10) {
                        SectionTitle("Nom")
                        Card(padding: 16) {
                            InputField(title: "Comment l’appelez-vous ?", text: $name, prompt: "Ma maison", focused: typing) {
                                TextField("", text: $name)
                                    .textInputAutocapitalization(.words)
                                    .focused($typing)
                                    .submitLabel(.done)
                            }
                        }
                    }
                    VStack(spacing: 10) {
                        SectionTitle("Partir de")
                        Card {
                            ForEach(Array(templates.enumerated()), id: \.offset) { index, option in
                                if index > 0 { RowDivider() }
                                Button { template = option.id } label: {
                                    HStack(spacing: 14) {
                                        IconBadge(symbol: option.symbol, tint: option.id == nil ? Theme.warm : Theme.accent)
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(option.title).font(.system(size: 16.5, weight: .semibold)).foregroundStyle(Theme.text)
                                            Text(option.detail).font(.system(size: 13.5)).foregroundStyle(Theme.muted)
                                        }
                                        Spacer(minLength: 8)
                                        Image(systemName: template == option.id ? "checkmark.circle.fill" : "circle")
                                            .font(.system(size: 22))
                                            .foregroundStyle(template == option.id ? Theme.accent : Theme.faint)
                                            .contentTransition(.symbolEffect(.replace))
                                    }
                                    .padding(.horizontal, 14)
                                    .frame(minHeight: 66)
                                }
                                .buttonStyle(RowButtonStyle())
                                .accessibilityAddTraits(template == option.id ? .isSelected : [])
                            }
                        }
                        Footnote(text: "L’éditeur s’ouvre ensuite : faites glisser pièces et lampes du doigt, pincez pour zoomer. Les lampes et les climatiseurs restent simulés tant que vous ne les reliez pas à vos vrais appareils.")
                    }
                    Button {
                        if model.hasCustomPlan { confirmReplace = true } else { create() }
                    } label: { Label("Créer et modifier", systemImage: "pencil.and.ruler.fill") }
                        .buttonStyle(PrimaryButtonStyle())
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                        .confirmationDialog("Remplacer \(model.customPlanName ?? "votre maison") ?", isPresented: $confirmReplace, titleVisibility: .visible) {
                            Button("Remplacer", role: .destructive) { create() }
                        } message: {
                            Text(model.macName == nil
                                 ? "Cet iPhone garde une seule maison à vous. Exportez d’abord l’actuelle depuis l’éditeur si vous voulez la conserver."
                                 : "Cet iPhone garde une seule maison à vous, et \(model.macName ?? "votre ordinateur") reçoit aussi la nouvelle.")
                        }
                }
                .padding(.horizontal, 18)
                .padding(.top, 8)
                .padding(.bottom, 32)
                .readableWidth()
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Theme.background)
            .navigationTitle("Nouvelle maison")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Theme.background, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
            }
        }
        .presentationBackground(Theme.background)
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.dark)
    }

    private func create() {
        model.createHome(name: name.trimmingCharacters(in: .whitespaces), template: template)
        dismiss()
    }
}
