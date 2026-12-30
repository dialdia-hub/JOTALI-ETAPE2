import { Link } from 'react-router-dom';

interface Props {
  compact?: boolean;
  asSpan?: boolean;
}

export default function BadgePlanBusiness({ compact = false, asSpan = false }: Props) {
  const classes = `inline-flex items-center gap-1 rounded-full bg-amber-50 font-bold text-ambre ring-1 ring-amber-200 transition-colors ${
    compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
  }`;

  const contenu = (
    <>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      Plan Business
    </>
  );

  if (asSpan) {
    return <span className={classes}>{contenu}</span>;
  }

  return (
    <Link to="/abonnement" className={`${classes} hover:bg-amber-100`}>
      {contenu}
    </Link>
  );
}
