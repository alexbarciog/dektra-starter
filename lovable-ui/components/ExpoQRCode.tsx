"use client";

import { useEffect, useState } from "react";

interface ExpoQRCodeProps {
  expoUrl: string;
}

export default function ExpoQRCode({ expoUrl }: ExpoQRCodeProps) {
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>("");

  useEffect(() => {
    // Use a public QR code API to generate the QR code
    // We'll use qr-server.com which is free and doesn't require API keys
    const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(expoUrl)}`;
    setQrCodeDataUrl(qrApiUrl);
  }, [expoUrl]);

  return (
    <div className="flex flex-col items-center justify-center h-full bg-gray-950 p-8">
      <div className="max-w-2xl w-full">
        {/* Header */}
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-white mb-3">
            Your App is Ready! 🎉
          </h2>
          <p className="text-gray-400 text-lg">
            Scan the QR code with your phone to test it
          </p>
        </div>

        {/* QR Code Card */}
        <div className="bg-gray-900 rounded-3xl p-8 border border-gray-800 shadow-2xl">
          {/* QR Code */}
          <div className="bg-white rounded-2xl p-6 mb-6 flex items-center justify-center">
            {qrCodeDataUrl ? (
              <img
                src={qrCodeDataUrl}
                alt="Expo QR Code"
                className="w-[300px] h-[300px]"
              />
            ) : (
              <div className="w-[300px] h-[300px] bg-gray-200 animate-pulse rounded-lg"></div>
            )}
          </div>

          {/* Instructions */}
          <div className="space-y-6">
            <div>
              <h3 className="text-white font-semibold text-lg mb-3 flex items-center gap-2">
                <span className="flex items-center justify-center w-8 h-8 bg-purple-600 rounded-full text-sm">
                  1
                </span>
                Download Expo Go
              </h3>
              <p className="text-gray-400 ml-10">
                Install the Expo Go app from the App Store (iOS) or Google Play
                Store (Android)
              </p>
              <div className="flex gap-3 ml-10 mt-3">
                <a
                  href="https://apps.apple.com/app/expo-go/id982107779"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-lg text-sm transition-colors flex items-center gap-2"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
                  </svg>
                  App Store
                </a>
                <a
                  href="https://play.google.com/store/apps/details?id=host.exp.exponent"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-lg text-sm transition-colors flex items-center gap-2"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L6.05,21.34L14.54,12.85L16.81,15.12M20.16,10.81C20.5,11.08 20.75,11.5 20.75,12C20.75,12.5 20.5,12.92 20.16,13.19L17.89,14.5L15.39,12L17.89,9.5L20.16,10.81M6.05,2.66L16.81,8.88L14.54,11.15L6.05,2.66Z"/>
                  </svg>
                  Google Play
                </a>
              </div>
            </div>

            <div>
              <h3 className="text-white font-semibold text-lg mb-3 flex items-center gap-2">
                <span className="flex items-center justify-center w-8 h-8 bg-purple-600 rounded-full text-sm">
                  2
                </span>
                Open Expo Go
              </h3>
              <p className="text-gray-400 ml-10">
                Launch the Expo Go app on your device
              </p>
            </div>

            <div>
              <h3 className="text-white font-semibold text-lg mb-3 flex items-center gap-2">
                <span className="flex items-center justify-center w-8 h-8 bg-purple-600 rounded-full text-sm">
                  3
                </span>
                Scan QR Code
              </h3>
              <p className="text-gray-400 ml-10">
                <span className="font-semibold text-white">iOS:</span> Open the
                Camera app and point it at the QR code
                <br />
                <span className="font-semibold text-white">Android:</span> Tap
                "Scan QR Code" in the Expo Go app
              </p>
            </div>
          </div>

          {/* URL Display */}
          <div className="mt-6 p-4 bg-gray-800 rounded-lg">
            <p className="text-gray-500 text-xs mb-1">Expo URL:</p>
            <p className="text-gray-300 text-sm font-mono break-all">
              {expoUrl}
            </p>
          </div>
        </div>

        {/* Additional Info */}
        <div className="mt-6 text-center">
          <p className="text-gray-500 text-sm">
            💡 Tip: Make sure your phone is connected to the internet
          </p>
        </div>
      </div>
    </div>
  );
}
