function SvgBase({ size = 18, strokeWidth = 1.8, className = '', children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={{ flexShrink: 0, display: 'block' }}
    >
      {children}
    </svg>
  )
}

export function IconMapPin({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </SvgBase>
  )
}

export function IconSearch({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <circle cx="11" cy="11" r="7.5" />
      <path d="m21 21-4.35-4.35" />
    </SvgBase>
  )
}

export function IconUser({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </SvgBase>
  )
}

export function IconHeart({ size = 18, filled = false, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={{ flexShrink: 0, display: 'block' }}
    >
      <path d="M19.5 12.572 12 20l-7.5-7.428A5 5 0 1 1 12 6.006a5 5 0 1 1 7.5 6.572" />
    </svg>
  )
}

export function IconCart({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M2.5 3.5h2.75l2.2 11.2a1.5 1.5 0 0 0 1.47 1.2h8.98a1.5 1.5 0 0 0 1.46-1.16L21 7.5H6.2" />
    </SvgBase>
  )
}

export function IconHome({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M3 10.5 12 3l9 7.5V20a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 20v-9.5Z" />
      <path d="M9.5 21.5v-7h5v7" />
    </SvgBase>
  )
}

export function IconLeaf({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </SvgBase>
  )
}

export function IconGrid({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
    </SvgBase>
  )
}

export function IconPackage({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="m12 2 8.5 4.9v10.2L12 22l-8.5-4.9V6.9L12 2Z" />
      <path d="M12 22V12" />
      <path d="m20.5 6.9-8.5 5.1-8.5-5.1" />
      <path d="m7.75 4.45 8.5 4.9" />
    </SvgBase>
  )
}

export function IconSupport({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M4 13a8 8 0 0 1 16 0" />
      <path d="M4 13v4a2 2 0 0 0 2 2h1a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1H4Z" />
      <path d="M20 13v4a2 2 0 0 1-2 2h-1a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3Z" />
      <path d="M18 19v1a2 2 0 0 1-2 2h-3" />
    </SvgBase>
  )
}

export function IconChevronDown({ size = 16, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="m6 9 6 6 6-6" />
    </SvgBase>
  )
}

export function IconChevronRight({ size = 16, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="m9 6 6 6-6 6" />
    </SvgBase>
  )
}

export function IconArrowRight({ size = 17, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </SvgBase>
  )
}

export function IconArrowLeft({ size = 17, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M19 12H5" />
      <path d="m11 6-6 6 6 6" />
    </SvgBase>
  )
}

export function IconFilter({ size = 17, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M3 6h18" />
      <path d="M7 12h10" />
      <path d="M10 18h4" />
    </SvgBase>
  )
}

export function IconClose({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </SvgBase>
  )
}

export function IconCheck({ size = 16, className = '' }) {
  return (
    <SvgBase size={size} strokeWidth={2.2} className={className}>
      <path d="M20 6 9 17l-5-5" />
    </SvgBase>
  )
}

export function IconPlus({ size = 16, className = '' }) {
  return (
    <SvgBase size={size} strokeWidth={2.2} className={className}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </SvgBase>
  )
}

export function IconMinus({ size = 16, className = '' }) {
  return (
    <SvgBase size={size} strokeWidth={2.2} className={className}>
      <path d="M5 12h14" />
    </SvgBase>
  )
}

export function IconTrash({ size = 16, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </SvgBase>
  )
}

export function IconTruck({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
      <path d="M15 18H9" />
      <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
      <circle cx="17" cy="18" r="2" />
      <circle cx="7" cy="18" r="2" />
    </SvgBase>
  )
}

export function IconShield({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </SvgBase>
  )
}

export function IconSparkles({ size = 18, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z" />
    </SvgBase>
  )
}

export function IconTag({ size = 17, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42Z" />
      <circle cx="7.5" cy="7.5" r="1" fill="currentColor" />
    </SvgBase>
  )
}

export function IconStar({ size = 16, filled = true, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={{ flexShrink: 0, display: 'block' }}
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  )
}

export function IconClock({ size = 17, className = '' }) {
  return (
    <SvgBase size={size} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </SvgBase>
  )
}
