import type { Metadata } from "next";
import "./globals.css";
import "./selectable-text.css";

export const metadata: Metadata = { title:"古籍集字系统", description:"检索、校对和选择《永乐大典》顶字卷影印版单字切片" };
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="zh-CN"><body>{children}</body></html>}
