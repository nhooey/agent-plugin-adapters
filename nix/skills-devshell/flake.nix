{
  description = "agent-plugin-adapters dev-shell skill set — an isolated sub-flake invoked at RUNTIME by the root devShell, never a root input. The skill sources live only in THIS flake's lock, so the root flake stays a leaf with zero skill inputs and transitive consumers never drag the skill mesh in.";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    systems.url = "github:nix-systems/default";

    # `agent-skills-nix` is the builder library, not a skill — it provides
    # `mkDevshellSkillsFlake`.
    agent-skills-nix = {
      url = "github:nhooey/agent-skills-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    # Every input below this divider is a skill source.

    # agent-skills-nixpkgs' `claude-code-tools` combination, this repository's family:
    # the base skills, the plan graph, shipped defaults, changelogs and
    # strict TypeScript.
    agent-skills-nixpkgs-combinations = {
      url = "github:nhooey/agent-skills-nixpkgs?dir=sources/combinations";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    # find-implicit-models, newer than the combination's pin of this
    # repository.
    software-design-skills = {
      url = "github:nhooey/software-design-skills";
      inputs = {
        nixpkgs.follows = "nixpkgs";
        agent-skill-flake.follows = "agent-skills-nix";
      };
    };
  };

  outputs =
    {
      nixpkgs,
      agent-skills-nix,
      ...
    }@inputs:
    agent-skills-nix.lib.mkDevshellSkillsFlake {
      inherit nixpkgs;
      systems = import inputs.systems;
      name = "agent-plugin-adapters-devshell";
      sources = [
        { source = inputs.agent-skills-nixpkgs-combinations.combinations.claude-code-tools; }
        # Finds the implicit models in a design, such as each harness's
        # lifecycle of hooks and tools; not in the family's combination.
        {
          source = inputs.software-design-skills;
          skills = [ "design-hygiene-find-implicit-models" ];
        }
      ];
    };
}
