/* Modulo: livelli di accesso e permessi.
   Unica fonte delle regole di autorizzazione usate dall'interfaccia.
   Le stesse regole sono applicate dal database a ogni richiesta:
   nascondere un pulsante non è mai l'unica protezione. */
(function (global) {
  "use strict";
  var GF = global.GF = global.GF || {};

  var AZIONI = [
    { codice: "visualizza", etichetta: "Visualizzare i dati" },
    { codice: "aggiungi", etichetta: "Inserire aziende, soggetti e formazioni" },
    { codice: "modifica", etichetta: "Modificare lo stato delle formazioni" },
    { codice: "elimina", etichetta: "Eliminare schede" },
    { codice: "esporta", etichetta: "Esportare CSV" },
    { codice: "gestisciUtenti", etichetta: "Vedere utenti e livelli" },
    { codice: "registro", etichetta: "Vedere il registro attività" },
    { codice: "tutteAziende", etichetta: "Vedere tutte le aziende" }
  ];

  var LIVELLI = {
    "amministratore": {
      etichetta: "Amministratore",
      descrizione: "Accesso completo: dati, inserimenti, modifiche, eliminazioni controllate, export, utenti e registro attività.",
      permessi: { visualizza:true, aggiungi:true, modifica:true, elimina:true, esporta:true, gestisciUtenti:true, registro:true, tutteAziende:true }
    },
    "operatore": {
      etichetta: "Operatore",
      descrizione: "Lavora su aziende, soggetti e formazioni di tutte le aziende. Niente eliminazioni, export o gestione utenti.",
      permessi: { visualizza:true, aggiungi:true, modifica:true, elimina:false, esporta:false, gestisciUtenti:false, registro:false, tutteAziende:true }
    },
    "sola_lettura": {
      etichetta: "Sola lettura",
      descrizione: "Consulta dashboard, elenchi e report di tutte le aziende. Non inserisce, non modifica, non esporta.",
      permessi: { visualizza:true, aggiungi:false, modifica:false, elimina:false, esporta:false, gestisciUtenti:false, registro:false, tutteAziende:true }
    },
    "azienda": {
      etichetta: "Azienda",
      descrizione: "Consulta soltanto i soggetti e le formazioni della propria azienda assegnata.",
      permessi: { visualizza:true, aggiungi:false, modifica:false, elimina:false, esporta:false, gestisciUtenti:false, registro:false, tutteAziende:false }
    }
  };

  GF.permessi = {
    azioni: AZIONI,
    livelli: LIVELLI,
    livelloValido: function (codice) {
      return Object.prototype.hasOwnProperty.call(LIVELLI, codice);
    },
    puo: function (livello, azione) {
      return !!(LIVELLI[livello] && LIVELLI[livello].permessi[azione]);
    },
    etichettaLivello: function (codice) {
      return LIVELLI[codice] ? LIVELLI[codice].etichetta : String(codice || "");
    }
  };
})(window);
