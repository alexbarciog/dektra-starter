/**
 * Expo Snack Preview Service
 * 
 * Purpose:
 * - Create instant web preview links via Expo Snack API
 * - Allows users to preview apps immediately while Daytona builds native bundles
 * - Provides quick iteration without waiting for full builds
 * 
 * Uses Expo Snack API:
 * - https://snack.expo.dev/--/api/v2/snack/save
 */

import { logInfo, logError, logWarn } from "./logs";

/**
 * Create an Expo Snack preview for React Native code
 * 
 * @param projectCode - The main App.tsx or App.js code content
 * @param userId - User identifier for logging
 * @param projectId - Project identifier for logging
 * @returns Snack preview URL or null if creation failed
 */
export async function createSnackPreview(
  projectCode: string,
  userId?: string,
  projectId?: string
): Promise<string | null> {
  try {
    await logInfo("SnackPreviewCreating", {
      codeLength: projectCode.length,
    }, { userId, projectId });

    // Prepare Snack API payload
    // Expo Snack expects files in a specific format
    const snackPayload = {
      manifest: {
        name: "Generated App Preview",
        sdkVersion: "54.0.0"
      },
      code: {
        App: {
          type: "CODE",
          contents: projectCode,
        },
      },
      dependencies: {
        expo: "~54.0.0",
        react: "18.3.1",
        "react-native": "0.78.7",
        "expo-status-bar": "~2.1.0",
      },
    };

    // Use Expo Snack API v2
    // Documentation: https://docs.expo.dev/snack/sdk-v2/
    const response = await fetch("https://exp.host/--/api/v2/snack/save", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(snackPayload),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(`Snack API responded with ${response.status}: ${errorText}`);
    }

    const data = await response.json();

    if (data?.id) {
      const snackId = data.id;
      const snackUrl = `https://snack.expo.dev/${snackId}`;
      
      await logInfo("SnackPreviewCreated", {
        snackId: snackId,
        snackUrl,
      }, { userId, projectId });

      return snackUrl;
    }

    // Fallback: try to extract snackId from response
    if (data?.snackId) {
      const snackId = data.snackId;
      const snackUrl = `https://snack.expo.dev/${snackId}`;
      
      await logInfo("SnackPreviewCreated", {
        snackId: snackId,
        snackUrl,
      }, { userId, projectId });

      return snackUrl;
    }
    
    // Try other possible fields (hash_id, hashId, slug)
    const snackId = data?.hash_id || data?.hashId || data?.slug;
    if (snackId) {
      const snackUrl = `https://snack.expo.dev/${snackId}`;
      
      await logInfo("SnackPreviewCreated", {
        snackId: snackId,
        snackUrl,
      }, { userId, projectId });

      return snackUrl;
    }

    await logWarn("SnackPreviewNoId", {
      response: data,
    }, { userId, projectId });

    return null;
  } catch (err: any) {
    await logError("SnackPreviewFailed", {
      error: err.message,
      stack: err.stack,
    }, { userId, projectId });

    // Don't throw - Snack preview is nice-to-have, not critical
    return null;
  }
}

/**
 * Create Snack preview from multiple files (full project structure)
 * 
 * @param files - Map of file paths to contents (e.g., { "App.tsx": "...", "components/Button.tsx": "..." })
 * @param userId - User identifier for logging
 * @param projectId - Project identifier for logging
 * @returns Snack preview URL or null if creation failed
 */
export async function createSnackPreviewFromFiles(
  files: Record<string, string>,
  userId?: string,
  projectId?: string
): Promise<string | null> {
  try {
    await logInfo("SnackPreviewCreatingFromFiles", {
      fileCount: Object.keys(files).length,
      files: Object.keys(files),
    }, { userId, projectId });

    // Convert files to Snack format
    const snackFiles: Record<string, { type: string; contents: string }> = {};
    for (const [path, content] of Object.entries(files)) {
      // Snack expects file paths without leading slashes
      const cleanPath = path.replace(/^\/+/, "");
      snackFiles[cleanPath] = {
        type: "CODE",
        contents: content,
      };
    }

    // Ensure App.tsx or App.js exists (required by Snack)
    if (!snackFiles["App.tsx"] && !snackFiles["App.js"]) {
      await logWarn("SnackPreviewNoEntryFile", {
        availableFiles: Object.keys(files),
      }, { userId, projectId });
      return null;
    }

    // Add app.json manifest if not present (required by Snack API)
    if (!snackFiles["app.json"] && !snackFiles["app.config.js"]) {
      const appJson = {
        expo: {
          name: "Generated App",
          slug: "generated-app",
          version: "1.0.0",
          orientation: "portrait",
          userInterfaceStyle: "light",
          platforms: ["ios", "android", "web"],
          web: {
            bundler: "metro",
            output: "static"
          }
        }
      };
      
      snackFiles["app.json"] = {
        type: "CODE",
        contents: JSON.stringify(appJson, null, 2),
      };
      
      await logInfo("SnackPreviewAddedAppJson", {
        generatedManifest: true
      }, { userId, projectId });
    }

    // Extract dependencies from package.json if present
    let dependencies: Record<string, string> = {
      expo: "~54.0.0",
      react: "19.1.0",
      "react-native": "0.81.5",
      "expo-status-bar": "~3.0.8",
    };
    
    if (snackFiles["package.json"]) {
      try {
        const packageJson = JSON.parse(snackFiles["package.json"].contents);
        if (packageJson.dependencies) {
          // Merge app's dependencies into Snack dependencies
          dependencies = { ...dependencies, ...packageJson.dependencies };
          await logInfo("SnackUsingAppDependencies", {
            dependencyCount: Object.keys(packageJson.dependencies).length,
            dependencies: Object.keys(packageJson.dependencies)
          }, { userId, projectId });
        }
      } catch (err: any) {
        await logWarn("SnackFailedToParsePackageJson", {
          error: err.message
        }, { userId, projectId });
      }
    }

    const snackPayload = {
      manifest: {
        name: "Generated App Preview",
        sdkVersion: "54.0.0"
      },
      code: snackFiles,
      dependencies,
    };

    // Log the files being sent to Snack for debugging
    await logInfo("SnackPayloadPrepared", {
      fileCount: Object.keys(snackFiles).length,
      files: Object.keys(snackFiles),
      hasAppEntry: !!(snackFiles["App.tsx"] || snackFiles["App.js"]),
    }, { userId, projectId });

    // Use Expo Snack API v2
    // Documentation: https://docs.expo.dev/snack/sdk-v2/
    const response = await fetch("https://exp.host/--/api/v2/snack/save", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(snackPayload),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(`Snack API responded with ${response.status}: ${errorText}`);
    }

    const data = await response.json();

    if (data?.id) {
      const snackId = data.id;
      const snackUrl = `https://snack.expo.dev/${snackId}`;
      
      await logInfo("SnackPreviewCreated", {
        snackId: snackId,
        snackUrl,
        fileCount: Object.keys(files).length,
      }, { userId, projectId });

      return snackUrl;
    }

    if (data?.snackId) {
      const snackId = data.snackId;
      const snackUrl = `https://snack.expo.dev/${snackId}`;
      
      await logInfo("SnackPreviewCreated", {
        snackId: snackId,
        snackUrl,
        fileCount: Object.keys(files).length,
      }, { userId, projectId });

      return snackUrl;
    }
    
    // Try other possible fields (hash_id, hashId, slug)
    const snackId = data?.hash_id || data?.hashId || data?.slug;
    if (snackId) {
      const snackUrl = `https://snack.expo.dev/${snackId}`;
      
      await logInfo("SnackPreviewCreated", {
        snackId: snackId,
        snackUrl,
        fileCount: Object.keys(files).length,
      }, { userId, projectId });

      return snackUrl;
    }

    await logWarn("SnackPreviewNoId", {
      response: data,
    }, { userId, projectId });

    return null;
  } catch (err: any) {
    await logError("SnackPreviewFailed", {
      error: err.message,
      stack: err.stack,
    }, { userId, projectId });

    return null;
  }
}

