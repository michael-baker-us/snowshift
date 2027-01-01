# Building and distributing Snowshift

[Development](development.md#verify) · [Third-party notices](../THIRD_PARTY_NOTICES.md) · [Changelog](../CHANGELOG.md)

Snowshift ships as a static website. The npm package is private. Its version identifies a local archive and does not imply a published release. Use the Git revision to identify a Pages build.

## Update notices

For dependency changes, including Dependabot updates, review the manifest and lockfile diff and run `npm ci`. Check the package's published license, any bundled code and the files used in the browser. For new assets, record the author, source URL, license, changes and redistribution rights before adding them.

1. Maintain the attribution summary above the generated marker in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). Update [browser credits](../public/licenses.txt) for runtime code, fonts, sounds, icons or art. Keep existing notices with their materials.
2. Run `npm run notices` from the repository root with Internet access and `tar` available. The [generator](../scripts/notices.ts) downloads all locked npm archives, including other platforms. It verifies SHA-512, package identity and license metadata, reads license files without installing the packages, and groups identical texts in the [appendix](dependency-licenses.txt).
3. Review the generated diff alongside the source changes. Investigate missing, changed or incompatible terms before distributing. Automated checks cannot establish permission for third-party artwork.
4. Run `npm run notices:check`. This offline check compares the lockfile, recorded appendix digest, inventory and browser credits. Regenerate after a dependency change even when it only affects development tools.

## Prepare an archive

For an intentional version change, use a command such as `npm version patch --no-git-tag-version` and review both npm files. Document user-visible changes under **Unreleased** until there is an actual release.

```sh
npm ci
npm run docs:check
npm test
npm pack
```

`npm pack` runs the production build through `prepack`. Inspect the printed archive name with `tar -tzf`. The archive contains the deployable site under `package/dist/` and includes the README, security notes, changelog and license files at package level. The [source repository](https://github.com/michael-baker-us/snowshift) contains the development guides and gallery.

Serve the contents of `dist/` together, including `LICENSE`, `THIRD_PARTY_NOTICES.md`, `docs/dependency-licenses.txt` and `licenses.txt`. Keep those files alongside the site in any offline wrapper or release archive. If bundling additional tools or browsers, review their separate terms.

## GitHub Pages

The [workflow](../.github/workflows/pages.yml) checks pull requests to `main`, pushes to `main` and manual runs. It compares site notices with the sources and the packaged site with `dist/`. Only pushes or manual runs on `main` can deploy. The deployment job alone receives Pages write access.

Use [GitHub Actions as the Pages source](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). Relative URLs support both a site root and `/snowshift/`. Check the production build locally with `npm run smoke`, then use `npm run smoke -- --pages` after an authorized deployment. See [browser setup](development.md#verify). For a regression, revert the responsible change through the normal review process and verify the redeployed build.
