/* Modulo: autenticazione e sessione.
   Accesso personale con email e password tramite il servizio di
   autenticazione collegato all'archivio. Nessuna registrazione pubblica:
   gli account sono creati soltanto dall'amministratore.
   Il token di accesso resta in memoria; per ripristinare la sessione
   dopo un ricaricamento della pagina si conserva, nella sola sessione
   del browser, il token di rinnovo. Nessun token viene mostrato o registrato. */
(function (global) {
  "use strict";
  var GF = global.GF = global.GF || {};
  var config = GF.configurazione;

  var sessione = null; /* { accessToken, refreshToken, scadeIl, utenteId, email } */

  function intestazioni(extra) {
    var h = { "apikey": config.chiavePubblica, "Content-Type": "application/json" };
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  function salvaRinnovo() {
    try {
      if (sessione) {
        global.sessionStorage.setItem(config.chiaveSessione, JSON.stringify({
          refreshToken: sessione.refreshToken,
          utenteId: sessione.utenteId,
          email: sessione.email
        }));
      } else {
        global.sessionStorage.removeItem(config.chiaveSessione);
      }
    } catch (e) { /* sessione non conservabile: resterà valida finché la pagina è aperta */ }
  }

  function leggiRinnovo() {
    try {
      var grezzo = global.sessionStorage.getItem(config.chiaveSessione);
      return grezzo ? JSON.parse(grezzo) : null;
    } catch (e) { return null; }
  }

  function impostaSessione(risposta) {
    sessione = {
      accessToken: risposta.access_token,
      refreshToken: risposta.refresh_token,
      scadeIl: Date.now() + (Number(risposta.expires_in || 3600) * 1000),
      utenteId: risposta.user ? risposta.user.id : (sessione ? sessione.utenteId : null),
      email: risposta.user ? risposta.user.email : (sessione ? sessione.email : null)
    };
    salvaRinnovo();
    return sessione;
  }

  function messaggioErrore(stato, corpo) {
    var codice = (corpo && (corpo.error_code || corpo.error)) || "";
    var testo = ((corpo && (corpo.msg || corpo.message || corpo.error_description)) || "").toLowerCase();
    if (stato === 429) return "Troppi tentativi di accesso. Attendi qualche minuto e riprova.";
    if (testo.indexOf("email not confirmed") !== -1)
      return "Account non ancora confermato. Contatta l'amministratore.";
    if (codice === "invalid_credentials" || testo.indexOf("invalid login credentials") !== -1)
      return "Email o password non corretti. Controlla i dati e riprova.";
    if (stato === 400 || stato === 401 || stato === 403)
      return "Accesso non riuscito. Controlla email e password e riprova.";
    return "Accesso non riuscito. Riprova tra qualche istante.";
  }

  function richiestaToken(corpo, tipo) {
    return fetch(config.indirizzoArchivio + "/auth/v1/token?grant_type=" + tipo, {
      method: "POST",
      headers: intestazioni(),
      body: JSON.stringify(corpo)
    }).then(function (risposta) {
      return risposta.json().catch(function () { return {}; }).then(function (dati) {
        if (!risposta.ok) throw new Error(messaggioErrore(risposta.status, dati));
        return impostaSessione(dati);
      });
    }, function () {
      throw new Error("Collegamento non riuscito. Controlla la connessione e riprova.");
    });
  }

  function accedi(email, password) {
    return richiestaToken({ email: email, password: password }, "password");
  }

  /* ---------- Recupero password ---------- */

  /* Invia il link di recupero all'email indicata, con ritorno
     all'indirizzo corrente. Per non rivelare se un account esiste,
     le risposte di rifiuto generiche valgono come invio accettato:
     chi chiama mostra sempre lo stesso messaggio. Restano segnalati
     soltanto attesa per troppi invii e collegamento non riuscito. */
  function richiediRecupero(email, indirizzoRitorno) {
    var url = config.indirizzoArchivio + "/auth/v1/recover?redirect_to=" +
      encodeURIComponent(indirizzoRitorno);
    return fetch(url, {
      method: "POST",
      headers: intestazioni(),
      body: JSON.stringify({ email: email })
    }).then(function (risposta) {
      if (risposta.ok) return true;
      if (risposta.status === 429) {
        throw new Error("Troppi invii ravvicinati. Attendi qualche minuto e riprova.");
      }
      if (risposta.status >= 500) {
        throw new Error("Invio non riuscito. Riprova tra qualche istante.");
      }
      return true;
    }, function () {
      throw new Error("Collegamento non riuscito. Controlla la connessione e riprova.");
    });
  }

  /* Sessione temporanea dal link email: resta soltanto in memoria,
     non viene conservata per il ripristino e sostituisce eventuali
     sessioni salvate in precedenza su questo browser. */
  function impostaSessioneRecupero(accessToken, refreshToken, scadeTraSecondi) {
    sessione = {
      accessToken: accessToken,
      refreshToken: refreshToken || "",
      scadeIl: Date.now() + (Number(scadeTraSecondi || 3600) * 1000),
      utenteId: null,
      email: null,
      recupero: true
    };
    try { global.sessionStorage.removeItem(config.chiaveSessione); } catch (e) { /* nessuna sessione salvata */ }
    return sessione;
  }

  /* Conferma il codice monouso presente in alcuni formati di link email
     e apre la stessa sessione temporanea di recupero. */
  function verificaCodiceRecupero(codiceMonouso) {
    return fetch(config.indirizzoArchivio + "/auth/v1/verify", {
      method: "POST",
      headers: intestazioni(),
      body: JSON.stringify({ type: "recovery", token_hash: codiceMonouso })
    }).then(function (risposta) {
      return risposta.json().catch(function () { return {}; }).then(function (dati) {
        if (!risposta.ok || !dati.access_token) {
          throw new Error("Il link di recupero è scaduto o non è più valido. " +
            "Richiedi un nuovo link per scegliere una nuova password.");
        }
        var s = impostaSessioneRecupero(dati.access_token, dati.refresh_token, dati.expires_in);
        if (dati.user) { s.utenteId = dati.user.id; s.email = dati.user.email; }
        return s;
      });
    }, function () {
      throw new Error("Collegamento non riuscito. Controlla la connessione e riprova.");
    });
  }

  function messaggioErroreAggiornamento(stato, corpo) {
    var codice = (corpo && (corpo.error_code || corpo.error)) || "";
    var testo = ((corpo && (corpo.msg || corpo.message || corpo.error_description)) || "").toLowerCase();
    if (stato === 429) return "Troppi tentativi ravvicinati. Attendi qualche minuto e riprova.";
    if (codice === "same_password" || testo.indexOf("different from the old") !== -1 ||
        testo.indexOf("same as") !== -1) {
      return "La nuova password deve essere diversa da quella precedente.";
    }
    if (codice === "weak_password" || testo.indexOf("password") !== -1) {
      return "La password scelta non è accettata. Rafforzala seguendo i requisiti e riprova.";
    }
    if (stato === 401 || stato === 403 || codice === "otp_expired" ||
        testo.indexOf("expired") !== -1 || testo.indexOf("invalid") !== -1) {
      return "Il link di recupero è scaduto o non è più valido. " +
        "Richiedi un nuovo link per scegliere una nuova password.";
    }
    return "Aggiornamento non riuscito. Riprova tra qualche istante.";
  }

  /* Aggiorna la password con la sessione temporanea del link email.
     Restituisce l'email dell'account, utile per precompilare l'accesso. */
  function aggiornaPassword(nuovaPassword) {
    if (!sessione || !sessione.accessToken || !sessione.recupero) {
      return Promise.reject(new Error(
        "Il link di recupero è scaduto o non è più valido. " +
        "Richiedi un nuovo link per scegliere una nuova password."));
    }
    return fetch(config.indirizzoArchivio + "/auth/v1/user", {
      method: "PUT",
      headers: intestazioni({ "Authorization": "Bearer " + sessione.accessToken }),
      body: JSON.stringify({ password: nuovaPassword })
    }).then(function (risposta) {
      return risposta.json().catch(function () { return {}; }).then(function (dati) {
        if (!risposta.ok) throw new Error(messaggioErroreAggiornamento(risposta.status, dati));
        return dati && dati.email ? dati.email : (sessione ? sessione.email : null);
      });
    }, function () {
      throw new Error("Collegamento non riuscito. Controlla la connessione e riprova.");
    });
  }

  /* Abbandona il recupero senza rete: la sessione temporanea sparisce. */
  function abbandonaRecupero() {
    if (sessione && sessione.recupero) sessione = null;
  }

  function rinnova() {
    var salvata = sessione && sessione.refreshToken
      ? { refreshToken: sessione.refreshToken }
      : leggiRinnovo();
    if (!salvata || !salvata.refreshToken) return Promise.resolve(null);
    return richiestaToken({ refresh_token: salvata.refreshToken }, "refresh_token")
      .catch(function () {
        sessione = null;
        salvaRinnovo();
        return null;
      });
  }

  /* Restituisce un token di accesso valido, rinnovandolo se sta per scadere. */
  function tokenValido() {
    if (sessione && sessione.accessToken && Date.now() < sessione.scadeIl - 30000) {
      return Promise.resolve(sessione.accessToken);
    }
    return rinnova().then(function (s) { return s ? s.accessToken : null; });
  }

  function esci() {
    var token = sessione ? sessione.accessToken : null;
    sessione = null;
    salvaRinnovo();
    if (!token) return Promise.resolve();
    return fetch(config.indirizzoArchivio + "/auth/v1/logout?scope=local", {
      method: "POST",
      headers: intestazioni({ "Authorization": "Bearer " + token })
    }).then(function () {}, function () {});
  }

  GF.autenticazione = {
    accedi: accedi,
    richiediRecupero: richiediRecupero,
    impostaSessioneRecupero: impostaSessioneRecupero,
    verificaCodiceRecupero: verificaCodiceRecupero,
    aggiornaPassword: aggiornaPassword,
    abbandonaRecupero: abbandonaRecupero,
    rinnova: rinnova,
    tokenValido: tokenValido,
    esci: esci,
    sessioneCorrente: function () { return sessione; },
    haSessioneSalvata: function () { return !!leggiRinnovo(); }
  };
})(window);
