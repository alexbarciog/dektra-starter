"use client";

import React from "react";
import { usePathname } from "next/navigation";

export default function Navbar() {
  const pathname = usePathname();
  const isGeneratePage = pathname?.startsWith("/generate");

  return (
    <nav className={`absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-6 py-4 ${isGeneratePage ? "bg-white" : ""}`}>
      {/* Logo & main navigation */}
      <div className="flex items-center gap-10">
        <a
          href="/"
          className="flex items-center hover:opacity-90 transition-opacity"
        >
          <img
            src={isGeneratePage ? "/dektra-ai-logo.png" : "/dektra-ai-logo-light.png"}
            alt="Logo"
            className="h-8 w-auto"
          />
        </a>

        <div className={`hidden md:flex items-center gap-8 text-sm ${isGeneratePage ? "text-gray-600" : "text-gray-300"}`}>
          <a href="#" className={isGeneratePage ? "hover:text-gray-900 transition-colors" : "hover:text-white transition-colors"}>
            Community
          </a>
          <a href="#" className={isGeneratePage ? "hover:text-gray-900 transition-colors" : "hover:text-white transition-colors"}>
            Enterprise
          </a>
          <a href="#" className={isGeneratePage ? "hover:text-gray-900 transition-colors" : "hover:text-white transition-colors"}>
            Learn
          </a>
          <a href="#" className={isGeneratePage ? "hover:text-gray-900 transition-colors" : "hover:text-white transition-colors"}>
            Shipped
          </a>
        </div>
      </div>

      {/* Auth buttons */}
      <div className="flex items-center gap-4 text-sm">
        <a
          href="#"
          className={isGeneratePage ? "text-black hover:text-gray-900 transition-colors" : "text-gray-300 hover:text-white transition-colors"}
        >
          Log in
        </a>
        <a
          href="#"
          className={isGeneratePage 
            ? "px-4 py-2 bg-black text-white rounded-lg font-semibold hover:bg-gray-800 transition-colors shadow-sm"
            : "px-4 py-2 bg-white text-black rounded-lg font-semibold hover:bg-gray-100 transition-colors"}
        >
          Get started
        </a>
      </div>
    </nav>
  );
}
