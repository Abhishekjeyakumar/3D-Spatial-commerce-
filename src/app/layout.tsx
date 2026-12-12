import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ARSpace — See It. Place It. Experience It.',
  description:
    'Browse furniture, workspace tech, and wall decor and place true-scale 3D products directly in your room using mobile Augmented Reality.',
  icons: {
    icon: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
