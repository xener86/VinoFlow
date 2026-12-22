import SwiftUI

struct LoginView: View {
    @Environment(AppModel.self) private var model
    @State private var server = ""
    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false

    private var isComplete: Bool { !server.isEmpty && !email.isEmpty && !password.isEmpty }

    var body: some View {
        NavigationStack {
            Form {
                if let notice = error ?? model.loginNotice {
                    Section { Text(notice).foregroundStyle(.red) }
                }
                Section("Serveur") {
                    TextField("https://vin.exemple.fr", text: $server)
                        .keyboardType(.URL)
                        .textContentType(.URL)
                        .accessibilityLabel("Adresse du serveur")
                }
                Section("Compte") {
                    TextField("Email", text: $email)
                        .keyboardType(.emailAddress)
                        .textContentType(.username)
                    SecureField("Mot de passe", text: $password)
                        .textContentType(.password)
                        .onSubmit(submit)
                }
                Section {
                    Button(action: submit) {
                        HStack {
                            Text("Se connecter")
                            Spacer()
                            if busy { ProgressView() }
                        }
                    }
                    .disabled(busy || !isComplete)
                }
            }
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .navigationTitle("VinoFlow")
        }
        .onAppear {
            if server.isEmpty { server = model.lastServer }
            if email.isEmpty { email = model.lastEmail }
        }
    }

    private func submit() {
        guard isComplete, !busy else { return }
        busy = true
        error = nil
        Task {
            do {
                try await model.login(server: server, email: email, password: password)
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }
}
