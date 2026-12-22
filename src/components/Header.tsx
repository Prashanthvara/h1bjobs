import Link from "next/link";

export function Header() {
    return (
        <header className="w-full py-4 bg-white/95 backdrop-blur-sm border-b border-gray-100 sticky top-0 z-50">
            <div className="max-w-7xl mx-auto px-7 md:px-10 lg:px-[150px] flex justify-between items-center gap-3">
                <Link href="/" className="font-bold text-[15px] min-[375px]:text-lg md:text-xl tracking-tight whitespace-nowrap hover:text-gray-700 transition-colors">
                    H1B Cap Exempt Jobs
                </Link>
                <nav className="flex gap-3 min-[375px]:gap-4 md:gap-8 text-[13px] min-[375px]:text-sm font-medium text-gray-600">
                    <Link href="/companies" className="hover:text-black transition-colors">Companies</Link>
                    <Link href="/about" className="hover:text-black transition-colors">About</Link>
                </nav>
            </div>
        </header>
    );
}
