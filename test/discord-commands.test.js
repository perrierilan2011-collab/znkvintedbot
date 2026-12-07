import test from 'node:test';
import assert from 'node:assert/strict';
import { commandDefinitions } from '../src/discord.js';

test('slash commands expose the admin-only /add member command', () => {
  const commands = commandDefinitions();
  const znk = commands.find((command) => command.name === 'znk');
  const add = commands.find((command) => command.name === 'add');

  assert.ok(znk);
  assert.ok(znk.options.some((option) => option.name === 'add'));
  assert.ok(add);
  assert.equal(add.description, 'Ajouter les comptes ZNK COP autorisés à ce serveur');
  assert.equal(add.default_member_permissions, '32');
  const options = new Map(add.options.map((option) => [option.name, option]));
  assert.equal(options.get('confirmer').type, 5);
  assert.equal(options.get('limite').type, 4);
  assert.equal(options.get('limite').max_value, 500);
  assert.equal(options.get('limite').min_value, 1);
});
