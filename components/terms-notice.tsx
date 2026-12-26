import Link from 'next/link';

// Section 10 of the Terms promises a notice on the site at least 14 days before a meaningful
// change applies. Publish this by January 1, 2027, or move the date here and in app/terms/page.tsx.
// Remove it after the change has applied.
export function TermsNotice() {
  return (
    <span className="terms-notice">
      <Link href="/terms/">
        Our Terms change on January 15, 2027: Viridis North LLC will operate
        VergeCommon.
      </Link>
    </span>
  );
}
