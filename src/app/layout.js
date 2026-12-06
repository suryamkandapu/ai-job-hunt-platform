import "./globals.css";

export const metadata = {
  title: "Job Hunt Agent",
  description: "Personalized job matching dashboard",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}