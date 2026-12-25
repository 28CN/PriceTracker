import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AppWindow,
  Bookmark,
  BookOpen,
  ChevronDown,
  Code2,
  Copy,
  Download,
  EllipsisVertical,
  LayoutDashboard,
  Monitor,
  Plus,
  Puzzle,
  Settings,
  Share,
  Share2,
  Smartphone,
  SquarePlus,
  Tag
} from 'lucide-react';

import PipArt from '@/components/PipArt';
import CopyCodePill from '@/components/CopyCodePill';
import InfoTip from '@/components/InfoTip';
import InstallButton from '@/components/InstallButton';

import trackStyles from './InstallTrack.module.css';

export const metadata: Metadata = {
  title: 'Install the app · PriceTracker',
  description: 'Install PriceTracker on your computer or phone. No app store needed.'
};

const BENEFITS = [
  {
    icon: AppWindow,
    title: 'Its own window and icon',
    body: 'Opens from your desktop or home screen like any other app.'
  },
  {
    icon: LayoutDashboard,
    title: 'Opens straight to your list',
    body: 'Jump directly to your prices without searching through tabs.'
  },
  {
    icon: Share2,
    title: 'Share from shop apps',
    body: 'On Android, tap Share then PriceTracker to add a product.'
  }
];

const QUESTIONS = [
  {
    question: 'Is it safe?',
    answer:
      'It is this website in its own window. No extension and no extra permissions. Your browser installs it, and you can remove it like any app.'
  },
  {
    question: 'Do I need the Chrome Web Store?',
    answer: 'No. Install apps like this come from the website itself; the store is only for extensions.'
  },
  {
    question: 'Does it work on any computer?',
    answer: 'Yes, in Chrome or Edge on Windows, Mac and Chromebook. Safari on Mac: File, then Add to Dock.'
  },
  {
    question: 'How do I uninstall it?',
    answer:
      'Chrome on a computer: open the app, then ⋮ menu, Uninstall PriceTracker. Or go to chrome://apps, right-click it, Remove from Chrome. Edge: go to edge://apps. Android: long-press the icon, then Uninstall or Remove. iPhone: long-press the home-screen icon, then Delete Bookmark or Remove App. It is a web app, so it is not in your Extensions list and cannot change other websites.'
  },
  {
    question: 'Why does the address bar say Track price?',
    answer:
      'The "Track price" button in Chrome’s address bar is Chrome’s own built-in feature. It only saves items to Chrome’s shopping list and does not add them to PriceTracker. Use the pinned PriceTracker extension button, right-click "Track in PriceTracker", or Android Share instead.'
  }
];

export default function InstallPage() {
  return (
    <main className="about-page install-page">
      <header className="about-hero glass-surface about-hero-mascot">
        <div className="about-hero-copy">
        <h1>Install PriceTracker</h1>
        <p className="about-lede">
          It is a web app you install from this site: no app store, no browser extension.
        </p>
        <InstallButton />
              </div>
        <PipArt scene="install-phone" height={112} className="install-pip" eager />
      </header>

      <section className="about-section glass-surface" aria-label="Benefits">
        <ul className="install-benefits">
          {BENEFITS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.title} className="install-benefit">
                <span className="install-benefit-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <div>
                  <h2>{item.title}</h2>
                  <p>{item.body}</p>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="about-note">It updates itself; remove it like any app.</p>
      </section>

      <section className="install-platforms" aria-label="Install steps by device">
        <article className="about-section glass-surface install-card is-computer">
          <h2 className="install-card-title">
            <Monitor size={18} aria-hidden="true" />
            Computer: Chrome or Edge
          </h2>
          <ol className="install-steps">
            <li>
              <span className="install-step-text">Click Install at the right of the address bar.</span>
              <div className="install-shot">
                {/* eslint-disable-next-line @next/next/no-img-element -- small pre-sized WebP, lazy below the fold */}
                <img
                  src="/install/desktop-install-icon.webp"
                  width={350}
                  height={66}
                  loading="lazy"
                  decoding="async"
                  alt="Chrome address bar with the Install icon on the right"
                />
              </div>
            </li>
            <li>
              <span className="install-step-text">Click Install.</span>
              <div className="install-shot">
                {/* eslint-disable-next-line @next/next/no-img-element -- small pre-sized WebP, lazy below the fold */}
                <img
                  src="/install/desktop-install-dialog.webp"
                  width={482}
                  height={190}
                  loading="lazy"
                  decoding="async"
                  alt="Browser dialog asking to install PriceTracker with an Install button"
                />
              </div>
            </li>
            <li>
              <span className="install-step-text">PriceTracker opens in its own window.</span>
              <div className="install-shot">
                {/* eslint-disable-next-line @next/next/no-img-element -- small pre-sized WebP, lazy below the fold */}
                <img
                  src="/install/desktop-installed-window.webp"
                  width={1200}
                  height={750}
                  loading="lazy"
                  decoding="async"
                  alt="PriceTracker open in its own desktop window"
                />
              </div>
            </li>
          </ol>
          <p className="about-note">No Install button? Open the browser menu (⋮ or …) and look for Install.</p>
        </article>

        <article className="about-section glass-surface install-card">
          <h2 className="install-card-title">
            <Smartphone size={18} aria-hidden="true" />
            Android: Chrome
          </h2>
          <ol className="install-steps">
            <li>
              <span className="install-step-text">Tap ⋮ at the top right.</span>
            </li>
            <li>
              <span className="install-step-text">Tap Add to Home screen, then Install.</span>
            </li>
            <li>
              <span className="install-step-text">Open PriceTracker from your home screen.</span>
            </li>
          </ol>

          <figure className="install-figure">
            <div className="phone-mock" aria-hidden="true">
              <div className="phone-bar">
                <span className="phone-url">pricetracker-au.vercel.app</span>
                <span className="phone-bar-btn is-active">
                  <EllipsisVertical size={14} />
                </span>
              </div>
              <div className="phone-screen">
                <div className="phone-menu">
                  <div className="phone-row">
                    <Plus size={13} />
                    <span>New tab</span>
                  </div>
                  <div className="phone-row">
                    <Bookmark size={13} />
                    <span>Bookmarks</span>
                  </div>
                  <div className="phone-row is-highlight">
                    <SquarePlus size={13} />
                    <span>Add to Home screen</span>
                  </div>
                  <div className="phone-row">
                    <Settings size={13} />
                    <span>Settings</span>
                  </div>
                </div>
              </div>
            </div>
            <figcaption>Illustration</figcaption>
          </figure>
        </article>

        <article className="about-section glass-surface install-card">
          <h2 className="install-card-title">
            <Smartphone size={18} aria-hidden="true" />
            iPhone and iPad: Safari
          </h2>
          <ol className="install-steps">
            <li>
              <span className="install-step-text">Tap Share (the square with an arrow).</span>
            </li>
            <li>
              <span className="install-step-text">Tap Add to Home Screen.</span>
            </li>
            <li>
              <span className="install-step-text">Tap Add.</span>
            </li>
          </ol>

          <figure className="install-figure">
            <div className="phone-mock" aria-hidden="true">
              <div className="phone-screen phone-screen-ios">
                <div className="phone-sheet">
                  <div className="phone-sheet-handle" />
                  <div className="phone-row">
                    <Copy size={13} />
                    <span>Copy</span>
                  </div>
                  <div className="phone-row">
                    <BookOpen size={13} />
                    <span>Add to Reading List</span>
                  </div>
                  <div className="phone-row is-highlight">
                    <SquarePlus size={13} />
                    <span>Add to Home Screen</span>
                  </div>
                  <div className="phone-row">
                    <Bookmark size={13} />
                    <span>Add Bookmark</span>
                  </div>
                </div>
              </div>
              <div className="phone-toolbar">
                <span className="phone-bar-btn is-active">
                  <Share size={14} />
                </span>
              </div>
            </div>
            <figcaption>Illustration</figcaption>
          </figure>
        </article>
      </section>

      <section className="about-section glass-surface" aria-labelledby="track-any-shop">
        <div className={trackStyles.sectionHead}>
          <h2 id="track-any-shop" style={{ margin: 0 }}>
            Track from a shop
          </h2>
          <InfoTip label="About Chrome Track price">
            Chrome’s own &ldquo;Track price&rdquo; button in the address bar only saves to Chrome’s
            shopping list, not PriceTracker.
          </InfoTip>
        </div>

        <div className={trackStyles.cards}>
          <article className={trackStyles.card}>
            <h3 className={trackStyles.cardTitle}>
              <Puzzle size={18} aria-hidden="true" />
              Computer: Chrome or Edge extension (v1.2.0)
            </h3>
            <ol className="install-steps">
              <li>
                <span className="install-step-text">Download the extension zip file (v1.2.0).</span>
                <a
                  href="/pricetracker-extension-1.2.0.zip"
                  download
                  className={trackStyles.downloadLink}
                >
                  <Download size={15} aria-hidden="true" />
                  <span>Download extension v1.2.0 (.zip)</span>
                </a>
              </li>
              <li>
                <span className="install-step-text">
                  Unzip it into a folder you will keep on your computer.
                </span>
              </li>
              <li>
                <span className="install-step-text">
                  Open a new tab and go to <CopyCodePill value="chrome://extensions" /> (or{' '}
                  <CopyCodePill value="edge://extensions" /> in Edge).
                </span>
              </li>
              <li>
                <span className="install-step-text">
                  Turn on <strong>Developer mode</strong>, click <strong>Load unpacked</strong>, and pick the unzipped folder.
                </span>
              </li>
              <li>
                <span className="install-step-text">
                  Visit PriceTracker while signed in — the extension connects automatically. On supported Australian
                  shop product pages, click the <strong>Track</strong> button next to the price to add the product,
                  attach the shop link to one you already track, or see its price history. You can also click the
                  toolbar icon or right-click any page.
                </span>
              </li>
            </ol>
            <p className={trackStyles.note}>
              This works without the Chrome Web Store. A store listing would only add one-click install and automatic
              updates; there is none yet, so a new version means downloading the zip again. Chrome on Android and
              Safari/Chrome on iPhone or iPad cannot install Chrome extensions. Use Android Share, or the userscript
              below.
            </p>
          </article>

          <article className={trackStyles.card}>
            <h3 className={trackStyles.cardTitle}>
              <Share2 size={18} aria-hidden="true" />
              Phone: Android Share
            </h3>
            <ol className="install-steps">
              <li>
                <span className="install-step-text">
                  Install the PriceTracker app first using the Android steps above.
                </span>
              </li>
              <li>
                <span className="install-step-text">
                  Open any shop product page and tap <strong>Share</strong>.
                </span>
              </li>
              <li>
                <span className="install-step-text">
                  Choose <strong>PriceTracker</strong> to save it as a new item or add it to one you
                  already track.
                </span>
              </li>
            </ol>

            <figure className="install-figure">
              <div className="phone-mock" aria-hidden="true">
                <div className="phone-bar">
                  <span className="phone-url">kmart.com.au/product/…</span>
                  <span className="phone-bar-btn is-active">
                    <Share2 size={14} />
                  </span>
                </div>
                <div className="phone-screen phone-screen-ios">
                  <div className="phone-sheet">
                    <div className="phone-sheet-handle" />
                    <div className="phone-row">
                      <Copy size={13} />
                      <span>Copy link</span>
                    </div>
                    <div className="phone-row is-highlight">
                      <Tag size={13} />
                      <span>PriceTracker</span>
                    </div>
                    <div className="phone-row">
                      <Share size={13} />
                      <span>Messages</span>
                    </div>
                  </div>
                </div>
              </div>
              <figcaption>Illustration</figcaption>
            </figure>
          </article>

          <article className={trackStyles.card}>
            <h3 className={trackStyles.cardTitle}>
              <Code2 size={18} aria-hidden="true" />
              Userscript (needs Violentmonkey or Tampermonkey)
            </h3>
            <ol className="install-steps">
              <li>
                <span className="install-step-text">
                  Install <strong>Violentmonkey</strong> or <strong>Tampermonkey</strong> in Firefox for Android
                  or any desktop browser. This is a stopgap, not the main way to use PriceTracker.
                </span>
              </li>
              <li>
                <span className="install-step-text">Open the userscript to install the same Track button and panel.</span>
                <a
                  href="/pricetracker.user.js"
                  className={trackStyles.downloadLink}
                >
                  <Download size={15} aria-hidden="true" />
                  <span>Install userscript (v1.2.0)</span>
                </a>
              </li>
              <li>
                <span className="install-step-text">
                  Visit PriceTracker while signed in once so it connects automatically.
                </span>
              </li>
            </ol>
          </article>
        </div>

        <p className={trackStyles.note}>
          Read our <Link href="/privacy">Privacy policy</Link> to see what the extension and userscript read, send, and
          store. The &ldquo;Track price&rdquo; button in Chrome’s address bar is Chrome’s own feature and only saves to
          Chrome’s shopping list, not PriceTracker.
        </p>
      </section>

      <section className="about-section glass-surface" aria-labelledby="install-faq">
        <h2 id="install-faq">Questions</h2>
        <div className="install-faq-list">
          {QUESTIONS.map((item) => (
            <details key={item.question} className="install-qa">
              <summary className="install-qa-summary">
                <span>{item.question}</span>
                <ChevronDown size={16} className="install-qa-chevron" aria-hidden="true" />
              </summary>
              <p className="install-qa-answer">{item.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}
