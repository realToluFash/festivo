# WhatsApp rate cards

Meta publishes a rate card for WhatsApp: about 30 markets, each with one USD price per message
for each category. The meter prices a message to a country the unit costs do not list from the
card in force (sc-149052). With no card in force, such a message is not sent.

Ops loads each card, from an ops ticket filed when the owner forwards Meta's notice of it.

## The file

Copy `services/api/config/billing/whatsapp-rates/stand-in.json` to a file beside it named for
Meta's date, such as `2027-01-01.json`, and put in Meta's own figures, never a third party's:

```json
{
  "markets": [
    { "name": "Germany", "utility": 0.07, "marketing": 0.1365, "countries": ["DE"] },
    { "name": "Other", "utility": 0.01, "marketing": 0.06 }
  ]
}
```

- `utility` and `marketing` are USD per message, as Meta prints them. An `authentication` price
  may stay in if you paste the whole row: the load ignores it, because Soirely sends none.
- `countries` are ISO 3166-1 alpha-2 codes, where Meta prints names. A country is in one market
  only. The load refuses a code no country has, and a country in two markets, and names them.
- Keep the markets in Meta's order and each market's codes in alphabetical order, then run
  `npx prettier --write` on the file. Long lists wrap to one code a line, so comparing two cards
  shows only what Meta changed.
- **Other** has no `countries`. It prices every country no other market names.

The file merges in a pull request the lead passes before it is loaded.

## Loading it

Check it, then load it, in the api container:

```bash
php bin/console app:whatsapp-rates:load config/billing/whatsapp-rates/2027-01-01.json 2027-01-01 --dry-run
php bin/console app:whatsapp-rates:load config/billing/whatsapp-rates/2027-01-01.json 2027-01-01 \
  --agent='<your name>' --note="<Meta's card date, and where the figures came from>"
```

The last line printed says when the card applies: 00:00 UTC on its date, or now if that has
passed. **A card loaded after its date is in force at once and cannot be taken back**, so run
the check first. A load whose date is older than the card in force also applies at once.

A card not yet in force can be taken back:

```bash
php bin/console app:whatsapp-rates:withdraw 2027-01-01 --agent='<your name>' --reason='<why>'
```

A wrong card already in force is corrected by loading another with a different date, such as
today's. Nothing already set aside is repriced.
