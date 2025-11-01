"use client";

import { useState, useEffect, useRef } from "react";

interface TypingIndicatorProps {
  text: string;
  showSpinner?: boolean;
}

export default function TypingIndicator({ text, showSpinner = true }: TypingIndicatorProps) {
  const [displayText, setDisplayText] = useState(text);
  const [prevText, setPrevText] = useState<string | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const previousTextRef = useRef<string>(text);

  useEffect(() => {
    if (text !== previousTextRef.current && previousTextRef.current) {
      // Text changed - show both old and new text with animations
      setPrevText(previousTextRef.current);
      setDisplayText(text);
      setIsAnimating(true);
      previousTextRef.current = text;
      
      // After animation completes, clear the old text
      const timer = setTimeout(() => {
        setPrevText(null);
        setIsAnimating(false);
      }, 200); // Match the animation duration

      return () => clearTimeout(timer);
    } else if (text !== previousTextRef.current) {
      // First time or no previous text - just set it
      setDisplayText(text);
      previousTextRef.current = text;
    }
  }, [text]);

  return (
    <div className="flex items-center gap-2 text-gray-600 text-sm relative">
      <img
        src="/black-logo-icon.png"
        alt="Dektra"
        className="w-5 h-5 shrink-0 breath-anim"
      />
      <div className="relative flex-1 min-h-[1.25rem]">
        {isAnimating && prevText && (
          <span className="break-words absolute top-0 left-0 typing-text-fade-out-up">
            {prevText}
          </span>
        )}
        <span className={`break-words ${isAnimating && prevText ? 'typing-text-fade-in' : ''}`}>
          {displayText}
        </span>
      </div>
      {showSpinner && (
        <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-gray-600 ml-1 flex-shrink-0"></div>
      )}
    </div>
  );
}

