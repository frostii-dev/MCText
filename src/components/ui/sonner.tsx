import { Toaster as Sonner, type ToasterProps } from 'sonner';

export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="bottom-right"
      toastOptions={{
        style: {
          background: '#111827',
          color: '#f3f4f6',
          border: '1px solid #1f2937',
          fontSize: '12px',
          fontFamily: 'var(--font-sans)',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.5)',
        },
        classNames: {
          success: '!border-lime-400/35',
          error: '!border-red-500/45',
        },
      }}
      {...props}
    />
  );
}
