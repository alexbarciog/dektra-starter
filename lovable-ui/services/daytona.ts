/**
 * DaytonaService (stub)
 * - Executes commands/build/tests in isolated sandboxes
 * - Reads process.env.DAYTONA_API_KEY when implemented
 */

export class DaytonaService {
  constructor() {
    // TODO: Initialize Daytona SDK client
  }

  async runCommand(command: string, cwd?: string): Promise<{ exitCode: number; output: string }>{
    // TODO: Execute command in sandbox
    return { exitCode: 0, output: "" };
  }

  async installDependency(pkg: string): Promise<{ ok: boolean }>{
    // TODO: Install dependency
    return { ok: true };
  }

  async runTests(): Promise<{ ok: boolean; report?: string }>{
    // TODO: Run project tests and return report
    return { ok: true };
  }

  async getLogs(): Promise<string>{
    // TODO: Retrieve logs
    return "";
  }
}


