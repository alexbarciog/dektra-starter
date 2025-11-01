"use client";

import { useState } from "react";

interface IPhoneFrameProps {
  previewUrl: string;
}

export default function IPhoneFrame({ previewUrl }: IPhoneFrameProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  return (
    <div className="flex items-center justify-center h-full bg-gray-950">
      <div className="flex flex-col items-center gap-4">
        <div className="relative">
          {/* iPhone 14 Pro Frame */}
          <div className="relative w-[375px] h-[812px] bg-black rounded-[60px] p-[14px] shadow-2xl border-[14px] border-gray-900">
            {/* Dynamic Island */}
            <div className="absolute top-[14px] left-1/2 -translate-x-1/2 w-[126px] h-[37px] bg-black rounded-full z-10"></div>

            {/* Screen */}
            <div className="relative w-full h-full bg-white rounded-[46px] overflow-hidden">
              {/* Status Bar */}
              <div className="absolute top-0 left-0 right-0 h-[54px] bg-white z-10 flex items-center justify-between px-8 pt-2">
                <span className="text-sm font-semibold">9:41</span>
                <div className="flex items-center gap-1">
                  {/* Signal */}
                  <svg className="w-4 h-3" viewBox="0 0 17 12" fill="none">
                    <rect width="3" height="12" rx="1" fill="currentColor"/>
                    <rect x="5" width="3" height="12" rx="1" fill="currentColor" opacity="0.5"/>
                    <rect x="10" width="3" height="12" rx="1" fill="currentColor" opacity="0.3"/>
                    <rect x="15" width="2" height="12" rx="1" fill="currentColor" opacity="0.3"/>
                  </svg>
                  {/* WiFi */}
                  <svg className="w-4 h-3" viewBox="0 0 16 12" fill="currentColor">
                    <path d="M8 12C8.73638 12 9.33333 11.4031 9.33333 10.6667C9.33333 9.93029 8.73638 9.33333 8 9.33333C7.26362 9.33333 6.66667 9.93029 6.66667 10.6667C6.66667 11.4031 7.26362 12 8 12Z"/>
                    <path fillRule="evenodd" clipRule="evenodd" d="M0 3.71429C2.20914 1.50514 5.21486 0 8.5 0C11.7851 0 14.7909 1.50514 17 3.71429L15.4286 5.28571C13.6 3.45714 11.1429 2.28571 8.5 2.28571C5.85714 2.28571 3.4 3.45714 1.57143 5.28571L0 3.71429Z"/>
                  </svg>
                  {/* Battery */}
                  <svg className="w-6 h-3" viewBox="0 0 25 12" fill="none">
                    <rect x="0" y="0" width="22" height="12" rx="2.5" stroke="currentColor" strokeWidth="1" fill="none"/>
                    <rect x="2" y="2" width="18" height="8" rx="1" fill="currentColor"/>
                    <rect x="23" y="4" width="2" height="4" rx="1" fill="currentColor"/>
                  </svg>
                </div>
              </div>

              {/* Loading State */}
              {isLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-white z-20">
                  <div className="text-center">
                    <div className="w-12 h-12 border-4 border-gray-200 border-t-purple-600 rounded-full animate-spin mx-auto mb-3"></div>
                    <p className="text-gray-600 text-sm font-medium">Loading Expo...</p>
                    <p className="text-gray-400 text-xs mt-1">This may take a moment</p>
                  </div>
                </div>
              )}

              {/* Error State */}
              {hasError && (
                <div className="absolute inset-0 flex items-center justify-center bg-white z-20 p-8">
                  <div className="text-center">
                    <svg className="w-16 h-16 text-red-400 mx-auto mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <p className="text-gray-600 text-sm font-medium">Preview Error</p>
                    <p className="text-gray-400 text-xs mt-1">Try scanning the QR code</p>
                  </div>
                </div>
              )}

              {/* App Content - Expo Web iframe */}
              <iframe
                src={previewUrl}
                className="w-full h-full border-0"
                title="Expo Web Preview"
                sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals"
                onLoad={() => setIsLoading(false)}
                onError={() => {
                  setIsLoading(false);
                  setHasError(true);
                }}
                allow="accelerometer; camera; geolocation; microphone"
              />
            </div>

            {/* Home Indicator */}
            <div className="absolute bottom-[20px] left-1/2 -translate-x-1/2 w-[134px] h-[5px] bg-gray-800 rounded-full"></div>
          </div>

          {/* Power Button */}
          <div className="absolute -right-[3px] top-[200px] w-[3px] h-[80px] bg-gray-900 rounded-r"></div>

          {/* Volume Buttons */}
          <div className="absolute -left-[3px] top-[160px] w-[3px] h-[60px] bg-gray-900 rounded-l"></div>
          <div className="absolute -left-[3px] top-[230px] w-[3px] h-[60px] bg-gray-900 rounded-l"></div>
        </div>

        {/* Info Text */}
        <div className="text-center">
          <p className="text-gray-400 text-sm">Expo Web Preview</p>
          <p className="text-gray-500 text-xs mt-1">For full mobile experience, scan QR code</p>
        </div>
      </div>
    </div>
  );
}
