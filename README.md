<picture>
  <source media="(max-width: 900px)" srcset="assets/cover-small.svg">
  <img src="assets/cover.svg" width="100%" alt="PTO pool. The headline asks 'Will I have any PTO left by May?' Under it, a swimming pool's water level climbs, then drops through the floor.">
</picture>

# PTO pool

Add the trips you want to take and see whether you'll have enough PTO when each one comes around. Your balance is a swimming pool: it fills on payday and drains when you're away.

It's one page that opens in your browser. There's nothing to install and no account, and your plan never leaves your computer.

## Why I built it

An HR system shows the PTO you have today. It's harder to see what you'll have in May, after a wedding in February.

I made the first version for one person's year of travel. We used it to decide which days of a trip to count as PTO, where to use or save flex time, and what other trips could fit in the rest of the year. This version is rebuilt so anyone can put in their own trips. The sample plan is made up.

![PTO pool. A year of PTO drawn as a swimming pool, with a made-up road trip that drains it 17.5 hours below the floor.](assets/screenshot.png)

## What you can decide with it

- **Which days cost PTO.** Tap a day on a trip's calendar to make it PTO, flex, remote or a holiday, and the pool updates.
- **Whether another trip fits.** Mark it as just a maybe and see if it would fit or leave a later trip short.
- **When to go.** Move a trip and see how many hours you'd have by then.

## Use it

1. Click the green **Code** button, then **Download ZIP**.
2. Open the ZIP, then double-click **index.html**.
3. Try the sample, then click **Use my own numbers** and fill in one sentence from your pay stub.

Your plan is saved in your browser. Click **Save a copy** to keep a file you can open on another computer.

## How it counts

- On a payday, new hours are added before that day's time off is taken.
- Weekends and holidays inside a trip don't use PTO.
- A flex day you haven't earned yet counts as PTO, and the page tells you.
- Limits on hours held, hours kept into January and expiring flex days are under **Company rules and holidays**.

## What it doesn't do

- Connect to your HR system or request time off
- Handle a workweek other than Monday to Friday, or half days
- Fill in holidays outside the US. You can remove the US ones and add your own.
- Know your company's rules. Check the totals with HR before you book.

## For developers

The PTO rules are in [planner.js](planner.js), separate from the page. Run the tests with `npm test`. There are no packages to install.

Made by [Amanda DeFrees](https://github.com/adefrees65). MIT license. The font, Libre Franklin, has its own open license in [fonts](fonts).
