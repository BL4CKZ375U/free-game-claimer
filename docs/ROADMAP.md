# Roadmap

What's left to do, so the owner and contributors can follow along. Finished work moves to [CHANGELOG.md](../CHANGELOG.md).

## Owner steps (store publishing)

- [x] Chrome Web Store: resubmit 2.0.1 (2.0.0 was rejected for keyword lists in the description)
- [ ] Chrome Web Store: wait for the review of 2.0.1, then share the listing link
- [ ] Firefox Add-ons: create an account, submit 2.0.1 by hand ([PUBLISHING.md](PUBLISHING.md))
- [ ] GitHub release `v2.0.1`: Actions → Release → Run workflow, **before** saving any store API keys
- [ ] Save the store API keys as repo secrets, so releases from 2.0.2 on reach the stores automatically

## Extension

- [x] Check the library after a claim (2.0.2)
- [ ] Store links on the website and README, once listings are approved (`site/links.json`)
- [ ] Daily store check in CI: catch store site changes before users do
- [ ] Translations: the store listing first, then the popup and notifications
- [ ] Optional: IndieGala's daily wheel

## Testing

- [ ] Prime Gaming with a Prime account (only mock-tested so far)
- [ ] Fab's hCaptcha prompt, live
- [ ] The **Allow all** setup on a fresh install

## Project

- [ ] Move the GitHub Actions to versions that don't run on Node 20 (deprecated by GitHub)
- [ ] Store extras: a 1400×560 marquee image; publishing on Edge Add-ons
