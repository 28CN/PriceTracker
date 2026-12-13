import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy · PriceTracker',
  description:
    'Privacy policy for the PriceTracker website, Chrome extension, and userscript.'
};

export default function PrivacyPage() {
  return (
    <main className="about-page">
      <header className="about-hero glass-surface">
        <div className="about-hero-copy">
          <h1>Privacy policy</h1>
          <p className="about-lede">
            Plain summary of what the PriceTracker Chrome extension, userscript, and website read, send, and store.
          </p>
        </div>
      </header>

      <section className="about-section glass-surface" aria-labelledby="privacy-reads">
        <h2 id="privacy-reads">What the extension reads</h2>
        <p>
          On supported Australian shop product pages, or when you click the toolbar button or right-click menu, the
          extension reads only the page&rsquo;s web address, product title, picture link, and listed price.
        </p>
        <p>
          It does not read your browsing history, other tabs, passwords, payment details, or messages.
        </p>
      </section>

      <section className="about-section glass-surface" aria-labelledby="privacy-sends">
        <h2 id="privacy-sends">What it sends</h2>
        <p>
          When you open the floating button on a supported shop product page, the extension sends that product page&rsquo;s
          web address to PriceTracker along with your personal extension token so it can check whether the item is already
          on your list and show its price history.
        </p>
        <p>
          When you choose <strong>Add to tracking</strong>, it sends the product link, title, picture link, and any
          category or Goal price you picked to your PriceTracker account.
        </p>
      </section>

      <section className="about-section glass-surface" aria-labelledby="privacy-storage">
        <h2 id="privacy-storage">What is stored in your browser</h2>
        <ul>
          <li>
            Your personal extension token and username are stored locally in <code>chrome.storage.local</code> so you stay
            signed in. The server only keeps a one-way SHA-256 hash of that token.
          </li>
          <li>
            Shops where you chose <strong>Hide on this shop</strong> are saved locally in your browser.
          </li>
          <li>
            Recent product lookups are cached briefly (up to 5 minutes) in browser session storage to avoid repeat
            requests.
          </li>
        </ul>
      </section>

      <section className="about-section glass-surface" aria-labelledby="privacy-userscript">
        <h2 id="privacy-userscript">Userscript fallback</h2>
        <p>
          The optional userscript (for Violentmonkey or Tampermonkey) follows the same rules: it stores your extension
          token in your userscript manager&rsquo;s local storage and sends requests only to PriceTracker.
        </p>
      </section>

      <section className="about-section glass-surface" aria-labelledby="privacy-no-tracking">
        <h2 id="privacy-no-tracking">No ads, no selling, no third-party analytics</h2>
        <p>
          We do not sell or share your data, show ads, or run third-party analytics trackers in the extension, userscript,
          or website.
        </p>
      </section>

      <section className="about-section glass-surface" aria-labelledby="privacy-control">
        <h2 id="privacy-control">Disconnecting and removing access</h2>
        <p>
          You can disconnect at any time from the floating panel (<strong>Disconnect</strong>), revoke any connected
          browser from your <Link href="/account">Account</Link> page, or remove the extension from your browser.
        </p>
      </section>

      <section className="about-section glass-surface" aria-labelledby="privacy-contact">
        <h2 id="privacy-contact">Questions</h2>
        <p>
          For help or questions about how PriceTracker works, visit the <Link href="/about">Guide and About page</Link>.
        </p>
      </section>
    </main>
  );
}
