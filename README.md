# Tab to Discord

Play something in a normal Chrome tab, click the extension, and everyone in your Discord voice channel hears that tab. It uses your own Chrome with your own logins, so if you pay for a music or video site without ads, there are no ads here either.

For **Windows 10 or 11**.

![The little window of the extension: it plays a tab called Test tones in the voice channel Lounge](docs/popup.png)

It has two parts, because a browser extension can't talk to Discord's voice servers by itself (they need UDP, and Chrome gives extensions no UDP):

```
Chrome tab  ->  extension  ->  helper on your PC (your own Discord bot)  ->  voice channel
```

## Install it
You need Google Chrome, a Discord account, and a Discord server where you have the **Manage Server** right (your own server is fine). Nothing else has to be installed. It takes about ten minutes, once.

**1. Download it**
1. Open the [newest release](https://github.com/BoltAiSomething/chrome-tab-to-discord/releases/latest) and click the file that ends in **-windows.zip**. (Not the green **Code** button: that is only the source.)
2. Right-click the downloaded file, choose **Extract All**, and put the folder where it can stay, like Documents.

**2. Start the helper**
1. Open the folder **Tab to Discord** and double-click **start.bat**.
2. Windows may warn that it doesn't know the publisher, because this is a hobby project without a paid certificate. Click **More info** and **Run anyway**, or just **Run**.
3. A black window opens. Leave it open: that's the helper. A setup page opens in your browser too. It shows the steps below and ticks each one off by itself.

![The setup page, at step 1: connect a Discord bot](docs/setup-page.png)

**3. Make your own Discord bot** (free)
1. Open [Discord's developer page](https://discord.com/developers/applications) and log in.
2. Click **New Application**, type the name your friends should see, and click **Create**.
3. Click **Bot** in the menu on the left.
4. Click **Reset Token**, then **Yes, do it!**, then **Copy**. The token is the bot's password: never put it in a chat.
5. Paste it on the setup page and click **Connect**.
6. Click **Invite the bot** on the setup page, pick your server, then **Continue** and **Authorize**.

**4. Add the extension to Chrome**
1. Type `chrome://extensions` in Chrome's address bar and press Enter.
2. Turn on **Developer mode**, at the top right.
3. Click **Load unpacked**, at the top left, and pick the folder **extension** inside the folder **Tab to Discord**. The setup page has a button that copies its address.
4. Click the puzzle piece next to the address bar, then the pin behind **Tab to Discord**.

**5. Play a song**
1. Join a voice channel in Discord.
2. In Chrome, open a tab with music and click **Tab to Discord**.
3. Pick the voice channel and press **Play this tab in Discord**. It works when the button shows **ON** and the bot is in the channel.
4. You're in the channel yourself, so turn off **I want to hear it too**. Otherwise you hear the music twice.

## Every time after that
1. Double-click **start.bat** and leave its black window open.
2. On the tab with your music, click **Tab to Discord**, pick the channel, and press **Play this tab in Discord**. The button shows **ON**.
3. Done? Press **Stop** there, or just close the tab or the black window.

You can close the little window while it plays. **Volume for your friends** changes only what they hear. **I want to hear it too** is about your own speakers: turn it off when you're in the voice channel yourself, or you hear the music twice.

## Remove it
1. Close the black window.
2. On `chrome://extensions`, click **Remove** at Tab to Discord.
3. Delete the folder **Tab to Discord**.
4. Delete the folder `.tab-to-discord` in your user folder (type `%USERPROFILE%` in the address bar of a folder window to get there). It holds the bot's token.
5. Don't need the bot any more? Delete it on [Discord's developer page](https://discord.com/developers/applications).

## Questions
- **Can we share one bot?** Better not. Whoever has the token can do everything the bot can, and two people can't play through one bot in the same server. Everybody makes their own, it's free.
- **I already have a bot, from Kenku FM for example.** You can use it, but Kenku FM doesn't let you copy its token. The setup page says what to do. Let only one of the two programs play at a time.
- **Friends hear nothing, but it says ON.** Right-click the bot in Discord and look at its **User Volume**, and whether somebody muted it.
- **Something else is wrong.** The extension says what, and what to do.
- **May I play anything?** Look at the rules of the site you play from. YouTube, for example, allows personal use only and forbids streaming its music to others.

## Good to know
- **Your token** is saved in your own user folder, not next to the program. So you can give the folder to a friend and your bot stays yours. The token goes to nobody but Discord.
- **Who can reach the helper:** it listens on your own PC only (`127.0.0.1:47820`), and lets in only this extension and its own setup page. A website can't fake that. Another program on your PC could, but that could also read the token itself.
- **The bot asks for three rights:** see channels, join and speak. It's deaf in the channel: it never receives what people say.
- **The sound:** Opus, stereo, 48 kHz, 128 kbit/s, with Discord's end-to-end encryption. Chrome encodes it and the helper passes it on untouched.
- **One tab at a time,** and one Chrome window that uses the helper. Stage channels aren't in the list.
- Don't move the folder afterwards: Chrome loads the extension from it. Moved it anyway? Add the extension again from the new place.
- **An update:** close the black window, unpack the new download over the old folder, and press the round arrow at Tab to Discord on `chrome://extensions`.

## For whoever changes it
| File | Its job |
|---|---|
| `extension/popup.js`, `.html`, `.css` | the little window |
| `extension/words.js` | what it says when something is wrong |
| `extension/offscreen.js` | keeps the music going while the popup is closed |
| `extension/sound.js`, `framer.worklet.js` | a tab's sound into Opus packets, and back to your own speakers |
| `extension/helper-link.js` | the line to the helper |
| `extension/badge.js` | ON or ! on the button |
| `extension/shared.js` | the port and packet size both sides use |
| `helper/main.js` | starts the helper, and what its window says |
| `helper/door.js` | who gets in: this PC, the extension, the setup page |
| `helper/session.js` | what the extension may ask for |
| `helper/bot.js` | the Discord login and the list of channels |
| `helper/call.js` | being in a voice channel |
| `helper/settings.js` | what is remembered: the token, and whether the extension was ever here |
| `helper/setup-page.js`, `helper/setup/` | the setup page: its back side, and the page itself |
| `helper/browser.js` | opens the setup page in your browser |
| `tools/pack.mjs` | makes the download |

- From the source: `npm install`, then `start.bat`. It uses your own Node.js, 22.12 or newer.
- `node tools/pack.mjs`: makes the download in `build/`.
- `npm test`: the quick tests, a few seconds, no browser and no Discord. They need `openssl` (it comes with Git). Close the helper first for the others.
- `node tools/click-through.mjs`: clicks through the real extension in a separate, silent test browser. Pictures land in `test/out`.
- `node tools/setup-walk.mjs`: walks through the setup page the same way.
- `node tools/soak.mjs 600`: ten minutes of test tones from a tab to the helper, measured.
- These three need Playwright's Chromium: `npx playwright-core install chromium`, or its path in `TEST_BROWSER`.
- The code is our own. Kenku FM's source (GPL-3.0) was only read to see how it works.

## What was tested (version 1.0.0, on Windows 10)
- **Ten minutes of test tones** from a real Chrome tab to the helper: 30,521 packets, none missing, none broken, left and right kept apart. The sound reached the helper after about 0.09 seconds, the same at the end as at the start. The helper used 0.2% of the processor.
- **Discord's side, with a pretend Discord:** joining, the end-to-end encryption (a pretend friend unlocks the sound and hears it), leaving, being kicked out, a wrong token, a lost connection. 35 quick tests. The important ones were seen to fail when the code was broken on purpose.
- **The little window and the setup page,** clicked through in a separate, silent test browser.
- **The Windows download,** unpacked in a new folder without any other Node.js: it starts in about 4 seconds, shows the setup page, and the real Discord refuses a made-up token.
- **In a real voice channel:** listened to by a person, not measured. It sounded great. The extra delay Discord adds wasn't measured.

## Licence
MIT: use it, change it, share it, even sell it, as long as the name in [LICENSE](LICENSE) stays in it. The download also holds Node.js and a few open-source libraries (discord.js and others). Their own licences are in there with them, and in [THIRD-PARTY-LICENCES.txt](THIRD-PARTY-LICENCES.txt).

Not made by or connected to Discord, Google, YouTube or Kenku FM.
