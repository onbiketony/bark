# Gestione Corrispettivi di Cassa e POS

Applicazione web per la gestione dei corrispettivi giornalieri di un'attività commerciale al dettaglio.

## Funzionalità

- **Registrazione vendite** con importo, aliquota IVA e metodo di pagamento (Contanti / POS / Misto)
- **Calcolo automatico** di imponibile e IVA per scorporo
- **Totali in tempo reale** suddivisi per contanti, POS, imponibile e IVA
- **Chiusura giornaliera** irreversibile dei corrispettivi
- **Storico** con dettaglio per giorno e riepilogo mensile
- **Stampa** del prospetto corrispettivi
- **Impostazioni** dati attività (ragione sociale, P.IVA, indirizzo)

## Avvio rapido

```bash
cd cash_register
pip install -r requirements.txt
python app.py
```

Aprire il browser su: http://localhost:5000

## Struttura database (SQLite locale)

| Tabella | Descrizione |
|---------|-------------|
| `vendite` | Ogni singola operazione registrata |
| `chiusure` | Riepilogo di ogni giornata chiusa |
| `impostazioni` | Dati dell'attività |

## Aliquote IVA supportate

| Aliquota | Tipo |
|----------|------|
| 22% | Ordinaria |
| 10% | Ridotta |
| 5%  | Ridotta speciale |
| 4%  | Super ridotta |
| 0%  | Esente / Fuori campo IVA |

## Note fiscali

L'applicazione calcola l'IVA **per scorporo** (metodo del divisore): l'importo inserito è il **lordo IVA inclusa**.

```
Imponibile = Importo lordo / (1 + aliquota/100)
IVA        = Importo lordo - Imponibile
```
