/* Modulo: accesso ai dati dell'archivio protetto.
   Tutte le letture e scritture passano da qui, con il token personale
   dell'utente collegato. Le regole di accesso per livello e per azienda
   sono applicate dal database a ogni richiesta. */
(function (global) {
  "use strict";
  var GF = global.GF = global.GF || {};
  var config = GF.configurazione;
  var auth = GF.autenticazione;

  var ultimoRegistroOk = null; /* null = nessuna scrittura ancora tentata */

  function messaggioErrore(stato, corpo) {
    var codice = corpo && corpo.code;
    if (stato === 401) return "Sessione scaduta. Accedi di nuovo.";
    if (stato === 403 || codice === "42501")
      return "Permesso negato per il tuo livello di accesso.";
    if (codice === "23505")
      return "Esiste già una scheda con questi dati: valore duplicato non ammesso.";
    if (codice === "23503")
      return "Scheda collegata ad altri dati: non può essere eliminata o modificata in questo modo.";
    if (codice === "23514" || codice === "23502")
      return "Dati non coerenti o incompleti: controlla i campi e riprova.";
    return "Operazione non riuscita. Riprova tra qualche istante.";
  }

  function esegui(metodo, percorso, corpo, riprovato) {
    return auth.tokenValido().then(function (token) {
      if (!token) throw new Error("Sessione scaduta. Accedi di nuovo.");
      var opzioni = {
        method: metodo,
        headers: {
          "apikey": config.chiavePubblica,
          "Authorization": "Bearer " + token,
          "Content-Type": "application/json"
        }
      };
      if (metodo === "POST" || metodo === "PATCH") {
        opzioni.headers["Prefer"] = "return=representation";
      }
      if (corpo !== undefined) opzioni.body = JSON.stringify(corpo);
      return fetch(config.indirizzoArchivio + "/rest/v1/" + percorso, opzioni)
        .then(function (risposta) {
          if (risposta.status === 401 && !riprovato) {
            return auth.rinnova().then(function (s) {
              if (!s) throw new Error("Sessione scaduta. Accedi di nuovo.");
              return esegui(metodo, percorso, corpo, true);
            });
          }
          if (risposta.status === 204) return null;
          return risposta.json().catch(function () { return null; }).then(function (dati) {
            if (!risposta.ok) throw new Error(messaggioErrore(risposta.status, dati));
            return dati;
          });
        }, function () {
          throw new Error("Collegamento non riuscito. Controlla la connessione e riprova.");
        });
    });
  }

  function leggi(tabella, query) {
    return esegui("GET", tabella + "?" + query);
  }

  function inserisci(tabella, record) {
    return esegui("POST", tabella, record).then(function (righe) {
      return righe && righe[0] ? righe[0] : null;
    });
  }

  function aggiorna(tabella, id, campi) {
    return esegui("PATCH", tabella + "?id=eq." + encodeURIComponent(id), campi)
      .then(function (righe) { return righe && righe[0] ? righe[0] : null; });
  }

  function elimina(tabella, id) {
    return esegui("DELETE", tabella + "?id=eq." + encodeURIComponent(id));
  }

  function profilo(utenteId) {
    return leggi("profili",
      "select=id,nome,email,livello,azienda_id,attivo&id=eq." + encodeURIComponent(utenteId))
      .then(function (righe) { return righe && righe[0] ? righe[0] : null; });
  }

  /* Carica tutte le schede visibili per il livello collegato.
     Il registro attività è richiesto soltanto a chi può vederlo. */
  function caricaTutto(puoVedereRegistro) {
    var richieste = [
      leggi("aziende", "select=*&order=ragione_sociale.asc"),
      leggi("qualifiche", "select=*&order=nome.asc"),
      leggi("corsi", "select=*&order=nome.asc"),
      leggi("soggetti", "select=*&order=cognome.asc,nome.asc"),
      leggi("formazioni", "select=*&order=data_inizio.asc.nullslast,creato_il.asc"),
      leggi("profili", "select=id,nome,email,livello,azienda_id,attivo&order=nome.asc")
    ];
    if (puoVedereRegistro) {
      richieste.push(leggi("registro_attivita", "select=*&order=creato_il.desc&limit=100"));
    }
    return Promise.all(richieste).then(function (r) {
      return {
        aziende: r[0] || [],
        qualifiche: r[1] || [],
        corsi: r[2] || [],
        soggetti: r[3] || [],
        formazioni: r[4] || [],
        profili: r[5] || [],
        registro: puoVedereRegistro ? (r[6] || []) : []
      };
    });
  }

  /* Registra un'azione nel registro attività. Un mancato registro non
     blocca mai l'operazione principale: viene segnalato nei controlli. */
  function registra(azione, entita, entitaId, dettaglio) {
    var s = auth.sessioneCorrente();
    if (!s || !s.utenteId) return Promise.resolve(false);
    return esegui("POST", "registro_attivita", {
      utente_id: s.utenteId,
      azione: azione,
      entita: entita,
      entita_id: entitaId ? String(entitaId) : null,
      dettaglio: dettaglio || {}
    }).then(function () {
      ultimoRegistroOk = true;
      return true;
    }, function () {
      ultimoRegistroOk = false;
      if (global.console && console.warn) {
        console.warn("Registro attività non aggiornato per l'azione: " + azione);
      }
      return false;
    });
  }

  GF.archivio = {
    leggi: leggi,
    inserisci: inserisci,
    aggiorna: aggiorna,
    elimina: elimina,
    profilo: profilo,
    caricaTutto: caricaTutto,
    registra: registra,
    registroFunzionante: function () { return ultimoRegistroOk; }
  };
})(window);
