# Tesla Fleet API

Connect a Tesla account from Settings → Connections. Nexus then shows each car's name, battery, and charging state. If the owner allowed location, the car is a marker on the Wump map, including in the car layout. A sleeping car is left asleep.

The client id and client secret stay on the server. They are not `NEXT_PUBLIC_` variables and they are not in git.

## What to enter on developer.tesla.com

Open the application and use the authorization-code grant (the option that includes user login, not machine-to-machine only).

| Field | Value |
|---|---|
| Allowed origin | `https://nexusproject.cc` |
| Allowed redirect URI | `https://nexusproject.cc/api/tesla/callback` |
| Allowed return URL | optional, `https://nexusproject.cc/` |

Scopes the login requests: `openid`, `offline_access`, `vehicle_device_data`, `vehicle_location`. Enable those on the application if the console has a scope list.

For local sign-in, also add origin `http://localhost:3000` and redirect URI `http://localhost:3000/api/tesla/callback`. Tesla allows `http://` only for localhost.

## Keys Martin generates

On a machine you control, not in the repo:

```bash
openssl ecparam -name prime256v1 -genkey -noout -out tesla-private.pem
openssl ec -in tesla-private.pem -pubout -out tesla-public.pem
```

Add these Vercel environment variables with empty files never committed:

| Name | Where | Notes |
|---|---|---|
| `TESLA_CLIENT_ID` | already set: production, preview, development | Server only. |
| `TESLA_CLIENT_SECRET` | already set: production and preview, sensitive | Server only. Add it to development too if you sign in locally. |
| `TESLA_PUBLIC_KEY` | production, preview, development | Contents of `tesla-public.pem`. A single line may use `\n` for line breaks. |
| `TESLA_PRIVATE_KEY` | production and preview, sensitive | Contents of `tesla-private.pem`. Nexus does not read this to list cars. Keep it for command signing later. Never put it in `TESLA_PUBLIC_KEY`. |
| `TESLA_REDIRECT_URI` | optional | Defaults to `{this site}/api/tesla/callback`. Set it only if the callback host is not the host the browser is on. |

`TESLA_CLIENT_SECRET` is not available to local development until you add it there. The live site already has it.

After `TESLA_PUBLIC_KEY` is deployed, this URL must return the public PEM:

`https://nexusproject.cc/.well-known/appspecific/com.tesla.3p.public-key.pem`

## Register the partner account

Tesla requires this once per region before vehicle calls work. From a shell that has the client id and secret (for example after `vercel env pull`), without putting the secret in the command line history if you can avoid it:

```bash
node scripts/tesla-partner.mts
```

That registers `nexusproject.cc` on the Europe and North America fleet hosts. The script prints status codes only.

Apply the Supabase migration `supabase/migrations/20261217091420_tesla_accounts.sql` before anyone connects. It stores access and refresh tokens per user. Row level security lets only that user read or change their row.

## What the owner sees

Settings → Connections → Connect Tesla. After Tesla sends them back, the car list appears. Disconnect removes the stored tokens. Refresh tokens are renewed on the server and are single-use. If Tesla revokes access, Nexus asks them to connect again.

`/tesla` is a large car-screen view of the same data: battery, rated and estimated range, usable percent, cabin and outside temperature, climate, lock state, charge limit, and odometer. Wump shows that reading too: a card, a range ring, a heading mark, and a note when a saved path is longer than the rated range. Show car recenters the map. Charging and fuel search from the car. A drive route that starts at the car says how much rated range would remain on arrival. The car screen keeps a drive log for the visit. A low usable battery is called out on both screens. Copy status copies one line. The Wump IPA allow list includes Tesla sign-in so Connect works inside the app. The battery bar marks the charge limit and shows how many percent remain until charging stops. While the car is online the page refreshes about every 15 seconds and shows speed and motor power. If Tesla reports Acceleration Boost, Ludicrous, Plaid, or a Performance package, that package is labeled on the speed card. Speed boost is a reading, not a switch. Open the page from the Connections card, or bookmark `https://nexusproject.cc/tesla` in the car browser. Show on map opens Wump on that car when location was granted. If it was not, Connect again asks Tesla for the missing location scope. A sleeping car is still left asleep. Nexus does not send vehicle commands.
