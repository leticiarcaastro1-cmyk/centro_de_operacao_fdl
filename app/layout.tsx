import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AuthProvider } from '@/components/Auth';
import { ToastProvider } from '@/components/ui';
import { SCRIPT_TEMA } from '@/components/Tema';

export const metadata: Metadata = {
  title: 'Central de Operações Millenium',
  description: 'Tráfego, criativos, financeiro e tarefas da operação (Fórmula da Leitura e Letrix).',
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#141b26' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
