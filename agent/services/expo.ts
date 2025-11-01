/**
 * Expo project bootstrapping and preview service
 * 
 * Purpose:
 * - Create Expo project structure (package.json, app.json)
 * - Start Expo web preview in Daytona
 * - Store and retrieve preview URLs
 */

import { logInfo, logWarn, logError } from "./logs";
import { githubCommitMultipleChanges, ensureProjectRepo } from "./github";
import { daytonaRunCommand, ensureProjectWorkspace } from "./daytona";
import { memorySet, memoryGet } from "./memory";

/**
 * Generate Expo project package.json content
 */
export function generateExpoPackageJson(appName: string, slug: string): string {
  const packageJson = {
    name: slug,
    version: "1.0.0",
    main: "expo/AppEntry.js",
    scripts: {
      start: "expo start",
      android: "expo start --android",
      ios: "expo start --ios",
      web: "expo start --web"
    },
    dependencies: {
      "expo": "~50.0.0",
      "expo-status-bar": "~1.11.1",
      "react": "18.2.0",
      "react-native": "0.73.4",
      "@expo/vector-icons": "^14.0.0"
    },
    devDependencies: {
      "@babel/core": "^7.20.0"
    },
    private: true
  };
  
  return JSON.stringify(packageJson, null, 2);
}

/**
 * Generate Expo project app.json content
 */
export function generateExpoAppJson(appName: string, slug: string): string {
  const appJson = {
    expo: {
      name: appName,
      slug: slug,
      version: "1.0.0",
      orientation: "portrait",
      userInterfaceStyle: "light",
      web: {
        bundler: "metro",
        favicon: "./assets/favicon.png"
      },
      assetBundlePatterns: ["**/*"]
    }
  };
  
  return JSON.stringify(appJson, null, 2);
}

/**
 * Bootstrap Expo project structure in GitHub repo
 */
export async function bootstrapExpoProject(
  userId: string,
  projectId: string,
  appName: string,
  slug: string,
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void
): Promise<void> {
  try {
    // Ensure repo exists
    await ensureProjectRepo(userId, projectId, emitEvent);
    
    // Check if package.json already exists
    try {
      const { githubReadFile } = await import("./github");
      const existingPackageJson = await githubReadFile("package.json", "main", userId, projectId);
      if (existingPackageJson) {
        await logInfo("ExpoProjectAlreadyExists", { projectId }, { userId, projectId });
        return; // Project already bootstrapped
      }
    } catch {
      // File doesn't exist, continue with bootstrap
    }
    
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "editing",
        message: "Creating Expo project structure...",
        timestamp: new Date().toISOString(),
      });
    }
    
    const packageJson = generateExpoPackageJson(appName, slug);
    const appJson = generateExpoAppJson(appName, slug);
    
    // Commit package.json and app.json
    await githubCommitMultipleChanges({
      files: [
        { path: "package.json", content: packageJson },
        { path: "app.json", content: appJson }
      ],
      message: "Initialize Expo project",
      userId,
      projectId,
      emitEvent,
    });
    
    await logInfo("ExpoProjectBootstrapped", { projectId, appName, slug }, { userId, projectId });
    
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "editing",
        message: "Expo project structure created",
        timestamp: new Date().toISOString(),
      });
    }
  } catch (err: any) {
    await logError("ExpoProjectBootstrapFailed", {
      projectId,
      appName,
      error: err.message
    }, { userId, projectId });
    throw new Error(`Failed to bootstrap Expo project: ${err.message}`);
  }
}

/**
 * Start Expo preview in Daytona with tunnel and web support
 * Returns Expo preview URLs (web and QR code)
 * Also captures web preview URL for iframe embedding
 * Auto-bootstraps Expo project if missing
 * Uses port-based readiness checks with minimal log polling
 * Retries up to 3 times on failure
 */
export async function startExpoWebPreview(
  userId: string,
  projectId: string,
  workspaceId?: string,
  emitEvent?: (event: { type: string; stage?: string; message: string; timestamp: string }) => void
): Promise<{ webUrl?: string; qrUrl?: string; previewUrl?: string }> {
  // Get or ensure workspace exists
  let finalWorkspaceId = workspaceId;
  if (!finalWorkspaceId) {
    finalWorkspaceId = await ensureProjectWorkspace(userId, projectId, emitEvent);
  }
  
  // Check if Expo project structure exists, auto-bootstrap if missing
  if (emitEvent) {
    emitEvent({
      type: "status_update",
      stage: "running",
      message: "🔍 Checking project structure...",
      timestamp: new Date().toISOString(),
    });
  }
  
  const { getDaytonaClient } = await import("./daytona");
  const client = await getDaytonaClient();
  const sandbox = await client.get(finalWorkspaceId);
  const rootDir = await sandbox.getUserRootDir();
  
  // Check if app.json or app.config.js exists
  const appJsonCheck = await sandbox.process.executeCommand("test -f app.json -o -f app.config.js && echo 'exists' || echo 'missing'", rootDir);
  
  if (!appJsonCheck.result?.includes("exists")) {
    // Auto-bootstrap Expo project
    await logInfo("ExpoPreviewAutoBootstrap", {
      workspaceId: finalWorkspaceId
    }, { userId, projectId });
    
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "running",
        message: "🛠️ Creating Expo project structure...",
        timestamp: new Date().toISOString(),
      });
    }
    
    // Create minimal app.json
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
    
    await sandbox.process.executeCommand(
      `cat > app.json << 'EOFMARKER'\n${JSON.stringify(appJson, null, 2)}\nEOFMARKER`,
      rootDir
    );
    
    // Check if package.json exists, create minimal one if missing
    const packageJsonCheck = await sandbox.process.executeCommand("test -f package.json && echo 'exists' || echo 'missing'", rootDir);
    
    if (!packageJsonCheck.result?.includes("exists")) {
      const packageJson = {
        name: "generated-app",
        version: "1.0.0",
        main: "expo/AppEntry.js",
        scripts: {
          start: "expo start",
          android: "expo start --android",
          ios: "expo start --ios",
          web: "expo start --web"
        },
        dependencies: {
          "expo": "~50.0.0",
          "react": "18.2.0",
          "react-native": "0.73.4",
          "react-dom": "18.2.0",
          "react-native-web": "~0.19.0",
          "expo-status-bar": "~1.11.1"
        },
        devDependencies: {
          "@babel/core": "^7.20.0"
        },
        private: true
      };
      
      await sandbox.process.executeCommand(
        `cat > package.json << 'EOFMARKER'\n${JSON.stringify(packageJson, null, 2)}\nEOFMARKER`,
        rootDir
      );
    } else {
      // Check if package.json has Expo dependencies
      const packageJsonContent = await sandbox.process.executeCommand("cat package.json", rootDir);
      const pkg = JSON.parse(packageJsonContent.result || "{}");
      
      // Add Expo dependencies if missing
      if (!pkg.dependencies?.expo) {
        await logInfo("ExpoPreviewAddingDeps", {
          workspaceId: finalWorkspaceId
        }, { userId, projectId });
        
        if (emitEvent) {
          emitEvent({
            type: "status_update",
            stage: "running",
            message: "📦 Adding Expo dependencies...",
            timestamp: new Date().toISOString(),
          });
        }
        
        // Install Expo if missing
        await sandbox.process.executeCommand("npm install expo@~50.0.0 --legacy-peer-deps", rootDir);
        await sandbox.process.executeCommand("npx expo install expo-status-bar --legacy-peer-deps", rootDir);
        await sandbox.process.executeCommand("npx expo install react-dom react-native-web --legacy-peer-deps", rootDir);
      }
    }
    
    // Create minimal App.js if it doesn't exist
    const appJsCheck = await sandbox.process.executeCommand("test -f App.js -o -f App.tsx && echo 'exists' || echo 'missing'", rootDir);
    
    if (!appJsCheck.result?.includes("exists")) {
      const appJs = `import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Generated App</Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 24,
    fontWeight: 'bold',
  },
});`;
      
      await sandbox.process.executeCommand(
        `cat > App.js << 'EOFMARKER'\n${appJs}\nEOFMARKER`,
        rootDir
      );
    }
    
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "running",
        message: "✅ Expo project structure created",
        timestamp: new Date().toISOString(),
      });
    }
  }
  
  if (emitEvent) {
    emitEvent({
      type: "status_update",
      stage: "running",
      message: "🧠 Installing dependencies...",
      timestamp: new Date().toISOString(),
    });
  }
  
  // Install dependencies first
  try {
    await daytonaRunCommand("npm install --legacy-peer-deps", finalWorkspaceId);
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "running",
        message: "✅ Dependencies installed",
        timestamp: new Date().toISOString(),
      });
    }
  } catch (err: any) {
    await logWarn("ExpoPreviewNpmInstallFailed", {
      workspaceId: finalWorkspaceId,
      error: err.message
    }, { userId, projectId });
    // Continue anyway - dependencies might already be installed
  }
  
  // Install React Native Web for web preview
  try {
    if (emitEvent) {
      emitEvent({
        type: "status_update",
        stage: "running",
        message: "📦 Installing web dependencies...",
        timestamp: new Date().toISOString(),
      });
    }
    await daytonaRunCommand("npx expo install react-dom react-native-web", finalWorkspaceId);
  } catch (err: any) {
    await logWarn("ExpoPreviewWebDepsFailed", {
      workspaceId: finalWorkspaceId,
      error: err.message
    }, { userId, projectId });
    // Continue anyway
  }
  
  // Try to start Expo with tunnel and web support
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (emitEvent) {
        if (attempt > 0) {
          emitEvent({
            type: "status_update",
            stage: "running",
            message: `Retrying Expo preview (attempt ${attempt + 1}/3)...`,
            timestamp: new Date().toISOString(),
          });
        } else {
          emitEvent({
            type: "status_update",
            stage: "running",
            message: "🚀 Starting Expo with tunnel and web support...",
            timestamp: new Date().toISOString(),
          });
        }
      }
      
      // Start Expo in background and poll for URLs
      const { getDaytonaClient } = await import("./daytona");
      const client = await getDaytonaClient();
      const sandbox = await client.get(finalWorkspaceId);
      const rootDir = await sandbox.getUserRootDir();
      
      if (emitEvent) {
        emitEvent({
          type: "status_update",
          stage: "running",
          message: "🚀 Starting Expo with tunnel and web support...",
          timestamp: new Date().toISOString(),
        });
      }
      
      // Start Expo in background
      await sandbox.process.executeCommand(
        "nohup npx expo start --tunnel --web --non-interactive > expo-preview.log 2>&1 &",
        rootDir
      );
      
      if (emitEvent) {
        emitEvent({
          type: "status_update",
          stage: "running",
          message: "⏳ Waiting for Expo to start...",
          timestamp: new Date().toISOString(),
        });
      }
      
      // Wait for Expo to be ready using port checks
      let expoUrl = "";
      let webUrl = "";
      let attempts = 0;
      const maxAttempts = 60; // 60 attempts * 3 seconds = ~3 minutes
      
      while ((!expoUrl || !webUrl) && attempts < maxAttempts) {
        attempts++;
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // Show progress every 10 seconds
        if (emitEvent && attempts % 4 === 0) {
          const elapsed = attempts * 3;
          emitEvent({
            type: "status_update",
            stage: "running",
            message: `⏳ Waiting for Expo URLs... (${elapsed}s)`,
            timestamp: new Date().toISOString(),
          });
        }
        
        // Try to get Metro bundler URL first (port 8081) - this is most reliable
        if (!expoUrl) {
          try {
            const metroPreview = await sandbox.getPreviewLink(8081);
            
            if (metroPreview.url) {
              // Metro is ready! Now read logs ONCE to get the exp:// tunnel URL
              const logResult = await sandbox.process.executeCommand("cat expo-preview.log 2>/dev/null || echo ''", rootDir);
              const logs = logResult.result || "";
              
              const expMatch = logs.match(/exp:\/\/[^\s\n\)]+/);
              if (expMatch) {
                expoUrl = expMatch[0];
                await logInfo("ExpoQRURLDetected", {
                  workspaceId: finalWorkspaceId,
                  url: expoUrl
                }, { userId, projectId });
                
                if (emitEvent) {
                  emitEvent({
                    type: "status_update",
                    stage: "running",
                    message: `✅ Expo Go URL ready: ${expoUrl}`,
                    timestamp: new Date().toISOString(),
                  });
                }
              }
            }
          } catch (e) {
            // Metro not ready yet, continue waiting
          }
        }
        
        // Try to get web server URL (port 19006)
        if (!webUrl) {
          try {
            const webPreview = await sandbox.getPreviewLink(19006);
            
            if (webPreview.url) {
              webUrl = webPreview.url;
              await logInfo("ExpoWebURLDetected", {
                workspaceId: finalWorkspaceId,
                url: webUrl
              }, { userId, projectId });
              
              if (emitEvent) {
                emitEvent({
                  type: "status_update",
                  stage: "running",
                  message: `✅ Web preview ready: ${webUrl}`,
                  timestamp: new Date().toISOString(),
                });
              }
            }
          } catch (e) {
            // Web server not ready yet, continue waiting
          }
        }
        
        // If we have Metro URL, we can proceed
        if (expoUrl && attempts > 20) {
          if (!webUrl) {
            webUrl = "pending";
          }
          break;
        }
      }
      
      // If we got Expo URL, success
      if (expoUrl) {
        return {
          qrUrl: expoUrl,
          webUrl: webUrl || undefined,
          previewUrl: webUrl || expoUrl
        };
      }
      
      // If no Expo URL but web detected, return web URL
      if (webUrl) {
        await logWarn("ExpoPreviewOnlyWeb", {
          workspaceId: finalWorkspaceId,
          webUrl
        }, { userId, projectId });
        return {
          webUrl,
          previewUrl: webUrl
        };
      }
      
      // Final fallback: try to get any preview URL
      try {
        const preview = await sandbox.getPreviewLink(8081);
        if (preview.url) {
          await logInfo("ExpoPreviewURLConstructed", {
            workspaceId: finalWorkspaceId,
            url: preview.url
          }, { userId, projectId });
          return {
            previewUrl: preview.url
          };
        }
      } catch (e) {
        // Continue
      }
      
      throw new Error("Expo preview started but no URLs could be extracted from logs");
    } catch (err: any) {
      lastError = err;
      await logWarn("ExpoPreviewStartAttempt", {
        attempt: attempt + 1,
        workspaceId: finalWorkspaceId,
        error: err.message
      }, { userId, projectId });
      
      if (attempt < 2) {
        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, 5000));
        continue;
      }
    }
  }
  
  // All attempts failed
  if (lastError) {
    await logError("ExpoPreviewStartFailed", {
      workspaceId: finalWorkspaceId,
      error: lastError.message
    }, { userId, projectId });
    throw new Error(`Failed to start Expo preview after 3 attempts: ${lastError.message}`);
  }
  
  throw new Error("Failed to start Expo preview");
}

/**
 * Save preview URL to project metadata
 */
export async function savePreviewUrl(
  userId: string,
  projectId: string,
  previewUrl: string
): Promise<void> {
  try {
    // Save to memory
    await memorySet(userId, projectId, "previewUrl", previewUrl);
    
    // Also save to .appmeta.json in repo if possible
    try {
      const { githubCommitChanges, githubReadFile } = await import("./github");
      
      let appMeta: any = {};
      try {
        const existingMeta = await githubReadFile(".appmeta.json", "main", userId, projectId);
        if (existingMeta) {
          appMeta = JSON.parse(existingMeta);
        }
      } catch {
        // File doesn't exist, create new one
      }
      
      appMeta.previewUrl = previewUrl;
      appMeta.lastUpdated = new Date().toISOString();
      
      await githubCommitChanges({
        path: ".appmeta.json",
        content: JSON.stringify(appMeta, null, 2),
        message: "Update preview URL",
        userId,
        projectId,
      });
    } catch (err: any) {
      // If file commit fails, it's okay - we saved to memory
      await logWarn("ExpoPreviewUrlFileSaveFailed", {
        error: err.message
      }, { userId, projectId });
    }
    
    await logInfo("ExpoPreviewUrlSaved", {
      projectId,
      previewUrl
    }, { userId, projectId });
  } catch (err: any) {
    await logError("ExpoPreviewUrlSaveFailed", {
      projectId,
      error: err.message
    }, { userId, projectId });
    throw new Error(`Failed to save preview URL: ${err.message}`);
  }
}

/**
 * Get preview URL from project metadata
 */
export async function getPreviewUrl(
  userId: string,
  projectId: string
): Promise<string | null> {
  try {
    // Try memory first
    const memoryUrl = await memoryGet<string>(userId, projectId, "previewUrl");
    if (memoryUrl) {
      return memoryUrl;
    }
    
    // Try .appmeta.json
    try {
      const { githubReadFile } = await import("./github");
      const appMetaContent = await githubReadFile(".appmeta.json", "main", userId, projectId);
      if (appMetaContent) {
        const appMeta = JSON.parse(appMetaContent);
        if (appMeta.previewUrl) {
          return appMeta.previewUrl;
        }
      }
    } catch {
      // File doesn't exist or parse failed
    }
    
    return null;
  } catch (err: any) {
    await logWarn("ExpoPreviewUrlGetFailed", {
      error: err.message
    }, { userId, projectId });
    return null;
  }
}


