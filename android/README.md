# Impostor na Play Store (TWA via Bubblewrap)

O app Android é um Trusted Web Activity que abre `https://nicolasmafra.github.io/simple-games/impostor/`. Fonte da verdade: `twa-manifest.json` (o projeto Gradle é gerado, não versionado).

## Gerar o .aab
Actions → **Android AAB** → *Run workflow*. O artefato `impostor-aab` contém o bundle.
- Com os secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD` e `ANDROID_KEY_PASSWORD` o `.aab` sai assinado (alias `android`, ver `twa-manifest.json`).
- Sem secrets sai não assinado (só valida o build).
- A cada nova versão na Play Store, incremente `appVersionCode` (e `appVersion`) em `twa-manifest.json`.

## Digital Asset Links (sem barra de URL)
O Android só remove a barra de URL se `https://nicolasmafra.github.io/.well-known/assetlinks.json` (raiz do domínio, não deste repo) listar `io.github.nicolasmafra.impostor` com o SHA-256 da chave de assinatura que a Play usa (Play Console → Integridade do app → Assinatura de apps). Isso exige o repo `nicolasmafra.github.io` com `.nojekyll`. Sem isso o app abre em Custom Tab (com barra de URL).

## Chaves
Keystore e senhas nunca entram no repositório (público): `.gitignore` bloqueia `*.keystore` e `*.jks`.
