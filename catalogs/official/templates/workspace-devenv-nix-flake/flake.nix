{
  description = "{{stack:projectName}} development environment";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      supportedSystems = [
        "x86_64-linux"
        "aarch64-linux"
        {{stack:#if runtime=node}}"x86_64-darwin"
        {{stack:/if}}{{stack:#if runtime=deno}}"x86_64-darwin"
        {{stack:/if}}"aarch64-darwin"
      ];
      forAllSystems = nixpkgs.lib.genAttrs supportedSystems;
      pkgsFor = system: import nixpkgs { inherit system; };
    in
    {
      devShells = forAllSystems (system:
        let
          pkgs = pkgsFor system;
        in
        {
          default = pkgs.mkShell {
            packages = with pkgs; [
              {{stack:#if runtime=bun}}bun
              {{stack:/if}}{{stack:#if runtime=deno}}deno
              {{stack:/if}}{{stack:#if runtime=bun}}nodejs_24
              {{stack:/if}}{{stack:#if runtime=node}}nodejs_24
              {{stack:/if}}
              git
            ];

            shellHook = ''
              {{stack:#if runtime=bun}}echo "Bun $(bun --version)"
              echo "Node $(node --version)"{{stack:/if}}{{stack:#if runtime=node}}echo "Node $(node --version)"{{stack:/if}}{{stack:#if runtime=deno}}echo "Deno $(deno --version | head -n 1)"{{stack:/if}}
            '';
          };
        }
      );
    };
}
