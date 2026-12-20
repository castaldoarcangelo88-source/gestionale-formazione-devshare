/* Modulo: recupero password.
   Riconosce il ritorno dal link ricevuto via email, in frammento o in
   query, e rimuove subito i dati sensibili dall'indirizzo mostrato.
   Nessun valore del link viene mostrato, salvato o registrato. */
(function (global) {
  "use strict";
  var GF = global.GF = global.GF || {};

  var PARAMETRI_SENSIBILI = [
    "access_token", "refresh_token", "expires_in", "expires_at",
    "token_type", "type", "code", "token_hash", "token",
    "error", "error_code", "error_description"
  ];

  function parametri(testo) {
    var valori = {};
    String(testo || "").replace(/^[#?]/, "").split("&").forEach(function (parte) {
      if (!parte) return;
      var uguale = parte.indexOf("=");
      var chiave = uguale >= 0 ? parte.slice(0, uguale) : parte;
      var valore = uguale >= 0 ? parte.slice(uguale + 1) : "";
      try {
        valori[decodeURIComponent(chiave.replace(/\+/g, " "))] =
          decodeURIComponent(valore.replace(/\+/g, " "));
      } catch (e) {
        valori[chiave] = valore;
      }
    });
    return valori;
  }

  function messaggioLinkNonValido(codice) {
    if (codice === "otp_expired" || codice === "expired_token") {
      return "Il link di recupero è scaduto. Richiedi un nuovo link per scegliere una nuova password.";
    }
    return "Il link di recupero non è più valido. Richiedi un nuovo link per scegliere una nuova password.";
  }

  /* Restituisce null quando l'indirizzo non riguarda il recupero.
     Altrimenti uno tra: errore, recupero con sessione temporanea,
     verifica con codice monouso da confermare al servizio. */
  function analizzaLink(indirizzo) {
    var testo = String(indirizzo || "");
    var hash = "";
    var senzaHash = testo;
    var posizioneHash = testo.indexOf("#");
    if (posizioneHash >= 0) {
      hash = testo.slice(posizioneHash + 1);
      senzaHash = testo.slice(0, posizioneHash);
    }
    var query = "";
    var posizioneQuery = senzaHash.indexOf("?");
    if (posizioneQuery >= 0) query = senzaHash.slice(posizioneQuery + 1);

    var daHash = parametri(hash);
    var daQuery = parametri(query);
    /* In caso di doppia presenza prevale il frammento, dove il servizio
       di autenticazione colloca la sessione di recupero. */
    var valori = {};
    Object.keys(daQuery).forEach(function (k) { valori[k] = daQuery[k]; });
    Object.keys(daHash).forEach(function (k) { valori[k] = daHash[k]; });

    var riguardaRecupero = valori.type === "recovery" || !!valori.token_hash ||
      !!valori.error || !!valori.error_code;
    if (!riguardaRecupero) return null;

    if (valori.error || valori.error_code) {
      return {
        tipo: "errore",
        messaggio: messaggioLinkNonValido(valori.error_code || valori.error)
      };
    }
    if (valori.type === "recovery" && valori.access_token) {
      return {
        tipo: "recupero",
        accessToken: valori.access_token,
        refreshToken: valori.refresh_token || "",
        scadeTraSecondi: Number(valori.expires_in || 3600)
      };
    }
    if (valori.type === "recovery" && valori.token_hash) {
      return { tipo: "verifica", codiceMonouso: valori.token_hash };
    }
    return { tipo: "errore", messaggio: messaggioLinkNonValido("") };
  }

  /* Toglie dall'indirizzo frammento e parametri sensibili, conservando
     percorso ed eventuali parametri non sensibili. */
  function pulisciUrlCorrente() {
    try {
      var loc = global.location;
      var conservati = [];
      String(loc.search || "").replace(/^\?/, "").split("&").forEach(function (parte) {
        if (!parte) return;
        var chiave = parte.split("=")[0];
        try { chiave = decodeURIComponent(chiave); } catch (e) { /* chiave grezza */ }
        if (PARAMETRI_SENSIBILI.indexOf(chiave) === -1) conservati.push(parte);
      });
      var pulito = loc.pathname + (conservati.length ? "?" + conservati.join("&") : "");
      global.history.replaceState(null, "", pulito);
    } catch (e) { /* indirizzo non modificabile: la sessione resta in memoria */ }
  }

  /* Indirizzo di ritorno per il link email: origine e percorso correnti,
     senza query né frammento. */
  function indirizzoRitorno() {
    var loc = global.location;
    if (loc.origin && loc.origin !== "null") return loc.origin + loc.pathname;
    return String(loc.href || "").split("#")[0].split("?")[0];
  }

  GF.recuperoPassword = {
    analizzaLink: analizzaLink,
    pulisciUrlCorrente: pulisciUrlCorrente,
    indirizzoRitorno: indirizzoRitorno,
    messaggioLinkNonValido: messaggioLinkNonValido
  };
})(window);
