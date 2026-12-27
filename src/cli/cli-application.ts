import { Command } from './command.interface.js';
import { CommandParser } from './command-parser.js';

type CommandCollection = Record<string, Command>;

export class CLIApplication {
  private readonly commands: CommandCollection = {};

  constructor(
    private readonly defaultCommand: string = '--help'
  ) {}

  public registerCommands(commands: Command[]): void {
    commands.forEach((command) => {
      if (Object.hasOwn(this.commands, command.name)) {
        throw new Error(`Command ${command.name} is already registered`);
      }
      this.commands[command.name] = command;
    });
  }

  public getCommand(commandName: string): Command {
    if (!Object.hasOwn(this.commands, commandName)) {
      throw new Error(`Unknown command: ${commandName}. Use --help to see supported commands.`);
    }
    return this.commands[commandName];
  }

  public async processCommand(argv: string[]): Promise<void> {
    const parsedCommand = CommandParser.parse(argv);
    const [commandName = this.defaultCommand] = Object.keys(parsedCommand);
    const command = this.getCommand(commandName);
    const commandArguments = parsedCommand[commandName] ?? [];
    await command.execute(...commandArguments);
  }
}
