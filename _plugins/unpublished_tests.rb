# frozen_string_literal: true

# Unit tests (*.test.js) live next to the post code they test. jekyll-postfiles publishes every file in a
# post's folder and ignores the exclude list, so drop the tests from the site before it is written.
Jekyll::Hooks.register :site, :post_render do |site|
  site.static_files.reject! { |file| file.path.end_with?(".test.js") }
end
