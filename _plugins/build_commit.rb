# frozen_string_literal: true

require "open3"

# Exposes the commit the site is built from as site.commit, so the footer shows which version is published.
Jekyll::Hooks.register :site, :after_init do |site|
  commit, status = Open3.capture2("git", "rev-parse", "HEAD", chdir: site.source)
  raise "Cannot read the commit of #{site.source}: git rev-parse HEAD failed" unless status.success?

  site.config["commit"] = commit.strip
end
