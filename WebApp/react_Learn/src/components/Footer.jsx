import { Link } from "react-router-dom";
import { useGetSettingsQuery } from "../store/api/settingsApi.js";
import { useListLegalPagesQuery } from "../store/api/legalPagesApi.js";
import { Icon, SolidIcon } from "./Icon.jsx";
import { WaveDivider } from "./WaveDivider.jsx";
import { ICON_PATHS, BRAND_ICON_PATHS } from "../utils/iconPaths.js";

const SOCIAL_LINKS = [
  {
    key: "facebookUrl",
    label: "Facebook",
    icon: BRAND_ICON_PATHS.facebook,
    className: "bg-[#1877F2] hover:bg-[#1360d6]",
  },
  {
    key: "instagramUrl",
    label: "Instagram",
    icon: BRAND_ICON_PATHS.instagram,
    className: "bg-gradient-to-br from-[#f9ce34] via-[#ee2a7b] to-[#6228d7] hover:opacity-90",
  },
  {
    key: "youtubeUrl",
    label: "YouTube",
    icon: BRAND_ICON_PATHS.youtube,
    className: "bg-[#FF0000] hover:bg-[#d90000]",
  },
];

export function Footer() {
  const { data: settings } = useGetSettingsQuery();
  const { data: legalPages = [] } = useListLegalPagesQuery();

  const addressLines = [settings?.addressLine1, settings?.addressLine2].filter(Boolean);
  const cityLine = [settings?.city, settings?.state, settings?.postalCode].filter(Boolean).join(", ");
  const socialLinks = SOCIAL_LINKS.filter(({ key }) => settings?.[key]);

  return (
    <footer className="relative overflow-hidden bg-gradient-to-b from-rose-100 to-rose-200 pt-8 sm:pt-12">
      <WaveDivider color="#f9f4ea" />
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 py-12 sm:grid-cols-3 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start gap-2">
          <img src="/logo.webp" alt="TheUniqPick" className="h-20 w-auto" />
          <p className="font-display text-lg font-semibold text-neutral-900">TheUniqPick</p>
          <p className="text-sm text-neutral-500">Everyday essentials, uniquely picked. 💕</p>
        </div>

        <div>
          <h3 className="font-display text-sm font-semibold uppercase tracking-wide text-rose-600">Quick links</h3>
          <ul className="mt-3 space-y-2 text-sm text-neutral-600">
            {legalPages.map((page) => (
              <li key={page.slug}>
                <Link to={`/${page.slug}`} className="hover:text-rose-600">
                  {page.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="font-display text-sm font-semibold uppercase tracking-wide text-rose-600">Get in touch</h3>
          <ul className="mt-3 space-y-2.5 text-sm text-neutral-600">
            {(addressLines.length > 0 || cityLine) && (
              <li className="flex items-start gap-2">
                <Icon path={ICON_PATHS.mapPin} className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>
                  {addressLines.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                  {cityLine && <span className="block">{cityLine}</span>}
                </span>
              </li>
            )}
            {settings?.supportPhone && (
              <li className="flex items-center gap-2">
                <Icon path={ICON_PATHS.phone} className="h-4 w-4 shrink-0 text-rose-400" />
                <a href={`tel:+91${settings.supportPhone}`} className="hover:text-rose-600">
                  +91 {settings.supportPhone}
                </a>
              </li>
            )}
            {settings?.supportEmail && (
              <li className="flex items-center gap-2">
                <Icon path={ICON_PATHS.mail} className="h-4 w-4 shrink-0 text-rose-400" />
                <a href={`mailto:${settings.supportEmail}`} className="hover:text-rose-600">
                  {settings.supportEmail}
                </a>
              </li>
            )}
          </ul>

          {socialLinks.length > 0 && (
            <div className="mt-5">
              <h3 className="font-display text-sm font-semibold uppercase tracking-wide text-rose-600">Follow us</h3>
              <div className="mt-3 flex items-center gap-3">
                {socialLinks.map(({ key, label, icon, className }) => (
                  <a
                    key={key}
                    href={settings[key]}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    title={label}
                    className={`flex h-10 w-10 items-center justify-center rounded-full text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${className}`}
                  >
                    <SolidIcon path={icon} className="h-5 w-5" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="border-t border-rose-300/50 py-4 text-center text-xs text-neutral-600">
        &copy; {new Date().getFullYear()} TheUniqPick. All rights reserved.
      </div>
    </footer>
  );
}
