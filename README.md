# Family Hub

A calm, touch-friendly family dashboard for a TV, tablet or spare monitor. It shows your Google Calendar, a grown-up's to-do list, the kids' chores with a points game, and a shared shopping list, all on one screen.

It runs entirely inside **your own Google account** using Google Apps Script. There's no server to rent, no subscription, and no outside login. Your calendar, lists and email stay with Google.

![The hub on a TV, with sample data](docs/hub.png)

## What it does

- **Calendar:** today, tomorrow, and the rest of the week from your Google Calendar. You can add other calendars too, like a sports schedule or a shared family calendar. Events that mention a kid's name get that kid's color.
- **Three Google Tasks lists:** your list, the kids' chores, and a shopping list. Everyone keeps using the Google Tasks app on their phones; the hub stays in sync.
- **Tap to check off.** Big buttons made for a touch screen.
- **Kids' points game:** points for every chore and a bonus for clearing their list. When a kid reaches the goal (100 by default), you get an email so you can plan a surprise, and they start the next round.
- **Shopping list** with an **Add to list** button. Every Sunday, checked items clear and unchecked ones carry over.
- **Morning email** to each kid with their open chores (optional).
- **Calendar reminders:** give a kid's chore a due date and it lands on the calendar so their phone reminds them (optional).
- **Grocery budget** with a receipt keypad on the screen, and optional reading of purchase-alert emails from your cards (optional).
- **Kids' phone view:** a QR code on the hub opens just the chore list on their phones. It works like an app once they add it to their home screen.
- **Easy on the eyes:** Linen, Sage and Evening themes, a warmth setting for nighttime, and an automatic switch to the dark theme after 8 PM.

| Setup screen | Kids' phone view |
|---|---|
| ![Setup screen](docs/setup.png) | ![Kids' phone view](docs/phone.png) |

## What you need

- A Google account (regular Gmail or Google Workspace) with Google Calendar and Google Tasks.
- Any screen with a web browser: a TV with a small PC, a tablet, an old laptop. A touch screen is nice but not required.
- About 15 minutes.

## Setup

### 1. Create the project

1. Go to [script.google.com](https://script.google.com) and click **New project**.
2. Click **Untitled project** at the top and name it **Family Hub**.

### 2. Add the four files

1. Click the **gear icon (Project Settings)** on the left. Tick **Show "appsscript.json" manifest file in editor**. While you're there, set **Time zone** to your own.
2. Go back to the **Editor** (the `< >` icon).
3. Open `appsscript.json`. Delete everything in it and paste in [`appsscript.json`](appsscript.json) from this repo. Change `"timeZone"` to yours if it isn't New York, for example `"America/Chicago"`, `"America/Los_Angeles"` or `"Europe/London"`.
4. Open `Code.gs`. Delete everything and paste in [`Code.gs`](Code.gs).
5. Click **+** next to Files, choose **HTML**, and name it exactly `Index` (no `.html`). Delete everything and paste in [`Index.html`](Index.html).
6. Do the same again for a second HTML file named exactly `Setup`, and paste in [`Setup.html`](Setup.html).
7. Press **Ctrl+S** (or **Cmd+S**) to save.

### 3. Run setup once

1. Make sure `Code.gs` is open. In the toolbar, open the dropdown next to **Run** and **Debug**, choose **setup**, and click **Run**.
2. Google asks for permission. Click **Review permissions**, pick your account, then **Advanced → Go to Family Hub (unsafe)** → **Allow**. It says "unsafe" only because this is your own script, not one from an app store. See [What the permissions are for](#what-the-permissions-are-for).

### 4. Turn it into a web page

1. Click **Deploy → New deployment**.
2. Click the gear next to **Select type** and choose **Web app**.
3. Set **Execute as: Me** and **Who has access: Anyone**.
4. Click **Deploy**.
5. Back in the editor, choose **showLinks** in the dropdown and click **Run**. The log at the bottom shows your links:
   - **Hub link:** the full hub. Keep it private, because anyone with it can see your hub.
   - **Kids phone link:** only the chore list. This is what the QR code on the hub opens.
   - **Setup screen:** where you change settings later. It's also in the hub's gear menu.

> **"Anyone" not offered?** Some Google Workspace accounts block it. Choose **Anyone with Google account** instead. The kids then need to be signed in to Google on their phones to use their link.

### 5. Fill in the setup screen

Open the **hub link**. The first time, it shows the setup screen. Add your name, your kids, pick your three Google Tasks lists (or create new ones), choose any extra calendars, and click **Save**. Then click **Open my hub**.

### 6. Put it on your screen

Open the hub link in a browser and make it full screen (**F11** on Windows and most Chromebooks).

To open it automatically when a Windows PC starts:
1. Press **Win+R**, type `shell:startup`, and press Enter. A folder opens.
2. Right-click in the folder and choose **New → Shortcut**.
3. Paste this, with your hub link in place of `YOUR-LINK`:
   ```
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk "YOUR-LINK"
   ```
4. Name it **Family Hub** and click **Finish**.
5. Set the PC to never sleep: **Settings → System → Power → Screen and sleep → Never**.

Press **Alt+F4** to close kiosk mode.

### 7. Samsung TV app (optional)

`tv-app/` is a small app for Samsung smart TVs (Tizen, 2017 and newer; made for The Frame QN32LS03CB). It opens your hub full screen, keeps the TV's screen saver off, and waits for Wi-Fi to come back if it drops. The **Back** button on the remote closes it.

One-time setup on the computer:
1. Install **Tizen Studio** (CLI version) from [developer.samsung.com](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html) to `C:\tizen-studio`. In its Package Manager, under **Extension SDK**, install **TV Extensions** and **Samsung Certificate Extension**.
2. Put your hub link (from `showLinks`) on one line in `tv-app\hub-url.txt`. This file stays on your computer and is never uploaded to GitHub.

One-time setup on the TV:
1. Open **Apps**, then type **1 2 3 4 5** on the remote. Turn **Developer mode** on, type this computer's IP address, and restart the TV (hold the power button until it turns off and on).
2. Find the TV's IP address under **Settings → General → Network → Network Status → IP Settings**.

Make a Samsung certificate (once per TV):
1. In a terminal run `C:\tizen-studio\tools\sdb.exe connect <TV IP>` so Tizen Studio can see the TV.
2. Open **Certificate Manager** (`C:\tizen-studio\tools\certificate-manager\certificate-manager.exe`), click **+**, choose **Samsung**, then **TV**, make a new author certificate, sign in with your Samsung account, and let it add the connected TV.

Build and install:
```
cd tv-app
.\Build-TvApp.ps1 -TvIp <TV IP>
```
Family Hub then sits in the TV's Apps list. To keep it on the Home row, highlight it and choose **Add to Home**.

## Weather

The hub shows the current weather next to the clock, and the forecast on Today, Tomorrow and each day of the week. It uses the free Open-Meteo forecast for the ZIP code on the setup screen (02176 to start), updated every 15 minutes. If the weather can't be reached, the hub carries on without it. Run `testWeather` in the editor to check it.

## Using it

**Giving chores to kids.** Start a task with a kid's name:

| You type in Google Tasks | Who it's for |
|---|---|
| `Ava: feed the cat` | Ava |
| `Ava & Ben: empty the dishwasher` | Ava and Ben (both get points) |
| `All: clean the garage` or just `Clean the garage` | Every kid |
| `Help Ben with his reading log` | Ben (his name is the only one in it) |

Give a chore a due date and (if reminders are on) it goes on your calendar, inviting the kid if you added their email.

**Points.** Each chore earns points (10 by default) and clearing your whole list earns a bonus (25). Unchecking a chore takes its points back. Points keep building until the goal; then you get an email and that kid starts over with any extra points. Change the numbers on the setup screen.

**Shopping.** Tap **Add to list** to add items from the screen. They show up in Google Tasks on everyone's phone right away. If the budget is on, tap **+ Receipt** to log a grocery trip. Every entry goes into a Google Sheet in your Drive called **Family Hub – Grocery Spending**, so you can fix or delete a line.

**Settings.** The gear button on your list card has the color theme, warmth, the automatic Evening switch, **Refresh now**, and **Hub setup**.

## Updating to a new version

1. Paste the new files over the old ones in the Apps Script editor and save.
2. Click **Deploy → Manage deployments**, click the pencil icon, choose **Version: New version**, and click **Deploy**.
3. Reload the hub page on your screen (**F5**).

Your links and settings stay the same.

**Prefer the command line?** The repo works with Google's [clasp](https://github.com/google/clasp) tool: `clasp create --type webapp --title "Family Hub" --rootDir .`, then `clasp push` and `clasp deploy`. Turn on the Apps Script API at [script.google.com/home/usersettings](https://script.google.com/home/usersettings) first.

## Handy extras

Run these from the dropdown in the Apps Script editor:

| Function | What it does |
|---|---|
| `showLinks` | Shows your hub, kids and setup links again |
| `showPoints` | Shows each kid's points and how many surprises they've earned |
| `resetPoints` | Starts everyone's points over |
| `testKidsEmail` | Sends today's morning emails right now |

## What the permissions are for

Google lists every permission the code could ever use. Here's what each one is for:

| Permission | Used for |
|---|---|
| Google Tasks | Reading and checking off your three lists, adding shopping items, the Sunday reset |
| Google Calendar | Showing your events; adding kids' due-date reminders (if turned on) |
| Send email as you | The kids' morning email and the "time for a surprise" email |
| Read your email | **Only** if you turn on card-alert reading. It searches only for the senders you type in, and only looks at the last 3 days |
| Google Sheets / Drive | The grocery spending sheet (only if the budget is on) |
| Run when you're not present | The Sunday reset, morning emails and points (scheduled tasks) |
| Your email address | Pre-filling "email me when a kid reaches the goal" |
| Connect to an external service | The weather: looks up your ZIP code (zippopotam.us) and the forecast (open-meteo.com). Only the ZIP code's location is sent |

Nothing about your family is sent anywhere outside your Google account (the weather look-up sends only the ZIP code's location). The hub's links contain long random keys, so only people you give a link to can open it. The kids' link can only see and check off the kids' chores; it can't see your calendar, your list, the budget or anyone's email address.

## Troubleshooting

- **The screen is blank or white.** Reload the whole page (F5). The hub refreshes its data every minute on its own and never needs to reload itself.
- **"Can't find the Google Tasks list."** A list was deleted or renamed in a way the hub lost track of. Open **Hub setup** from the gear menu and pick the list again.
- **A kid never gets the morning email.** School email accounts often block mail from outside the school. Use a personal address on the setup screen.
- **The Sunday reset or morning email happens at the wrong hour.** The project's time zone doesn't match yours. Fix it under **Project Settings → Time zone**, then open **Hub setup** and click **Save** once.
- **A change you made doesn't show up.** After pasting new code you need a new deployment version (see [Updating](#updating-to-a-new-version)), then a reload of the hub page.

## License

MIT: free to use, change and share. See [LICENSE](LICENSE).
