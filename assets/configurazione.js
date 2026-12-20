/* Modulo: configurazione del collegamento all'archivio protetto.
   Contiene soltanto l'indirizzo del progetto e la chiave pubblica,
   protetta dalle regole di accesso applicate dal database.
   Nessuna chiave riservata deve mai entrare in questo file. */
(function (global) {
  "use strict";
  var GF = global.GF = global.GF || {};

  GF.configurazione = {
    indirizzoArchivio: "https://wyuaztvhvgtvjwvipzpi.supabase.co",
    chiavePubblica: "sb_publishable_IntqJgHkCyo3OjuLtOZOZg_ra1XxP39",
    chiaveSessione: "gestionale-formazione-sessione"
  };
})(window);
