// This module is independent of the recipe app so guest use also works offline.
const el = (id) => document.getElementById(id);
const dialog = el("accountDialog");
const form = el("accountForm");
const email = el("accountEmail");
const password = el("accountPassword");
const confirmPassword = el("accountConfirm");
const submit = el("accountSubmit");
const status = el("accountStatus");
const authReturn = new URL(location.href).searchParams.get("auth");
let client,
  session,
  mode = "login",
  busy = false;
let connection = "Carregant el compte…";

function setMode(next, clearStatus = true) {
  mode = next;
  if (clearStatus) status.textContent = "";
  const signedIn = mode === "session";
  const reset = mode === "reset";
  const signup = mode === "signup";
  const recovery = mode === "recovery";
  const title = {
    login: "Inicia sessió",
    signup: "Crea un compte",
    recovery: "Recupera la contrasenya",
    reset: "Tria una contrasenya nova",
    session: "El teu compte",
  }[mode];
  el("accountTitle").textContent = title;
  el("accountIntro").hidden = signedIn || reset;
  el("accountIntro").textContent = recovery
    ? "Et podem enviar un enllaç per recuperar l’accés al compte."
    : "Entra amb el correu i la contrasenya. Pots continuar usant CookAI com a convidat.";
  el("accountModes").hidden = signedIn || reset || recovery;
  el("loginMode").setAttribute("aria-pressed", String(mode === "login"));
  el("signupMode").setAttribute("aria-pressed", String(signup));
  form.hidden = signedIn;
  el("accountSession").hidden = !signedIn;
  el("accountEmailField").hidden = reset;
  email.disabled = reset;
  el("accountPasswordField").hidden = recovery;
  password.disabled = recovery;
  password.setAttribute(
    "autocomplete",
    signup || reset ? "new-password" : "current-password",
  );
  password.minLength = signup || reset ? 8 : 0;
  password.value = "";
  confirmPassword.value = "";
  el("accountConfirmField").hidden = !signup && !reset;
  confirmPassword.disabled = !signup && !reset;
  confirmPassword.required = !confirmPassword.disabled;
  el("accountForgot").hidden = mode !== "login";
  el("accountForgot").disabled = !client;
  el("accountBack").hidden = !recovery;
  submit.textContent =
    {
      login: "Entrar",
      signup: "Crea un compte",
      recovery: "Envia l’enllaç",
      reset: "Desa la contrasenya",
    }[mode] || "";
  submit.disabled = !client || busy;
  if (!client) status.textContent = connection;
}

function startDialog() {
  if (!dialog.open) dialog.showModal();
}
function displaySession(nextSession) {
  session = nextSession;
  el("accountButton").textContent = session ? "El meu compte" : "Inicia sessió";
  el("accountIdentity").textContent = session?.user?.email || "";
}
function cleanCallback() {
  const url = new URL(location.href);
  for (const key of [
    "auth",
    "code",
    "error",
    "error_code",
    "error_description",
  ])
    url.searchParams.delete(key);
  history.replaceState(history.state, "", url);
}
function onAuthEvent(event, nextSession) {
  const wasSignedIn = Boolean(session);
  displaySession(nextSession);
  if (event === "PASSWORD_RECOVERY") {
    setMode("reset");
    startDialog();
    cleanCallback();
  } else if (
    (event === "INITIAL_SESSION" && mode !== "reset") ||
    (event === "SIGNED_OUT" && wasSignedIn) ||
    (event === "SIGNED_IN" && !wasSignedIn && mode !== "reset")
  ) {
    // Prefer the initiating form's feedback; the browser broadcasts these events too.
    if (!busy) setMode(session ? "session" : "login");
    if (authReturn && event === "INITIAL_SESSION" && mode !== "reset") {
      startDialog();
      status.textContent = session
        ? "Ja tens accés al compte."
        : "No s’ha pogut obrir l’enllaç. Comprova que no hagi caducat i obre’l al navegador on el vas demanar.";
      cleanCallback();
    }
  }
}

function loadSdk() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/api/auth-sdk";
    script.onload = () =>
      window.supabase?.createClient
        ? resolve(window.supabase.createClient)
        : reject(new Error("SDK no disponible"));
    script.onerror = reject;
    document.head.appendChild(script);
  });
}
async function connect() {
  try {
    const response = await fetch("/api/auth-config", { cache: "no-store" });
    if (!response.ok) throw new Error("Compte no disponible");
    const config = await response.json();
    if (!config.enabled) {
      connection =
        "Els comptes encara no estan activats en aquesta versió. Pots fer servir CookAI com a convidat.";
    } else {
      const createClient = await loadSdk();
      client = createClient(config.url, config.key, {
        auth: {
          flowType: "pkce",
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: "cookai-auth-v1",
        },
      });
      client.auth.onAuthStateChange(onAuthEvent);
    }
  } catch {
    connection =
      "Ara mateix no podem connectar amb els comptes. Torna-ho a provar actualitzant la pàgina.";
  }
  setMode(mode, false);
}

function redirect(kind) {
  return new URL("/?auth=" + kind, location.origin).href;
}

const knownErrors = {
  invalid_credentials: "El correu o la contrasenya no són correctes.",
  email_not_confirmed: "Revisa el correu i confirma el compte abans d’entrar.",
  weak_password: "Tria una contrasenya més forta.",
  same_password: "Tria una contrasenya diferent de l’anterior.",
  over_email_send_rate_limit:
    "Espera uns minuts abans de demanar un altre correu.",
  over_request_rate_limit:
    "Has fet massa intents seguits. Espera una mica i torna-ho a provar.",
  signup_disabled: "Ara mateix el registre no està disponible.",
};

el("accountButton").onclick = () => {
  if (!dialog.open && mode !== "reset") setMode(session ? "session" : "login");
  startDialog();
};
el("loginMode").onclick = () => setMode("login");
el("signupMode").onclick = () => setMode("signup");
el("accountForgot").onclick = () => setMode("recovery");
el("accountBack").onclick = () => setMode("login");
dialog.addEventListener("close", () => {
  password.value = confirmPassword.value = "";
  // Allow a paused password-change form to be reopened while the recovery session lasts.
});
form.onsubmit = async (event) => {
  event.preventDefault();
  if (!client || busy) return;
  const action = mode;
  if (
    (action === "signup" || action === "reset") &&
    password.value !== confirmPassword.value
  ) {
    status.textContent = "Les contrasenyes no coincideixen.";
    confirmPassword.focus();
    return;
  }
  busy = true;
  submit.disabled = true;
  status.textContent = "Un moment…";
  const address = email.value.trim();
  const secret = password.value;
  try {
    let result;
    if (action === "login")
      result = await client.auth.signInWithPassword({
        email: address,
        password: secret,
      });
    if (action === "signup")
      result = await client.auth.signUp({
        email: address,
        password: secret,
        options: { emailRedirectTo: redirect("confirm") },
      });
    if (action === "recovery")
      result = await client.auth.resetPasswordForEmail(address, {
        redirectTo: redirect("recovery"),
      });
    if (action === "reset")
      result = await client.auth.updateUser({ password: secret });
    if (result.error) {
      if (action === "recovery" && result.error.code === "user_not_found") {
        status.textContent =
          "Si hi ha un compte amb aquest correu, hi rebràs l’enllaç.";
        return;
      }
      throw result.error;
    }
    if (result.data?.session) displaySession(result.data.session);
    if (action === "recovery") {
      status.textContent =
        "Si hi ha un compte amb aquest correu, hi rebràs l’enllaç. Obre’l en aquest mateix navegador.";
    } else if (action === "signup" && !result.data.session) {
      setMode("login");
      status.textContent =
        "Si cal confirmar el compte, rebràs un correu. Obre l’enllaç en aquest navegador i, si cal, torna a entrar.";
    } else {
      setMode("session");
      status.textContent =
        action === "reset"
          ? "Contrasenya actualitzada."
          : "Ja has iniciat sessió.";
    }
  } catch (error) {
    status.textContent =
      knownErrors[error.code] ||
      "No s’ha pogut completar l’acció. Torna-ho a provar.";
  } finally {
    password.value = confirmPassword.value = "";
    busy = false;
    submit.disabled = false;
  }
};
el("accountLogout").onclick = async () => {
  const button = el("accountLogout");
  button.disabled = true;
  try {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw error;
    displaySession(null);
    email.value = "";
    setMode("login");
    status.textContent = "Sessió tancada en aquest navegador.";
  } catch {
    status.textContent = "No s’ha pogut tancar la sessió. Torna-ho a provar.";
  } finally {
    button.disabled = false;
  }
};
if (authReturn) startDialog();
setMode("login");
connect();
