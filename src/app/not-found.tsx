import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#F4F5F7] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl bg-white border border-[#E5E7EB] p-8 text-center space-y-4 shadow-sm">
        <div className="text-3xl font-extrabold text-[#FF5800]">404</div>
        <h1 className="text-lg font-extrabold text-[#121214]">
          Page Not Found
        </h1>
        <p className="text-xs text-[#424242]">
          The requested Rental Portal page could not be found.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-5 py-2.5 text-xs font-bold transition"
        >
          Back to Rental Portal
        </Link>
      </div>
    </div>
  );
}
