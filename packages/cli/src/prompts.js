import * as clack from "@clack/prompts";

function bail() {
  clack.cancel("Cancelled.");
  process.exit(1);
}

export async function promptPreset(presets) {
  const choice = await clack.select({
    message: "Which preset?",
    options: presets.map((p) => ({ value: p.id, label: p.id, hint: p.description })),
  });
  if (clack.isCancel(choice)) bail();
  return choice;
}

export async function promptProjectName(defaultName) {
  const name = await clack.text({
    message: "Project name",
    placeholder: defaultName,
    defaultValue: defaultName,
    validate: (value) => {
      const v = value || defaultName;
      if (!/^[a-z0-9-]+$/.test(v)) return "lowercase letters, numbers, and hyphens only";
    },
  });
  if (clack.isCancel(name)) bail();
  return name || defaultName;
}

/** Password-masks anything that looks like a secret/token/key by name. */
export async function promptSecrets(keys) {
  const values = {};
  for (const key of keys) {
    const isSensitive = /SECRET|TOKEN|KEY/i.test(key);
    const value = isSensitive ? await clack.password({ message: key }) : await clack.text({ message: key });
    if (clack.isCancel(value)) bail();
    values[key] = value;
  }
  return values;
}
