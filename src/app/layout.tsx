import './globals.css';import type { Metadata } from 'next';
export const metadata:Metadata={title:'StudyFlow — подготовка к экзаменам',description:'Учебная платформа: конспекты, карточки и тесты из ваших лекций.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="ru"><body>{children}</body></html>}
