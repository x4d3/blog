# frozen_string_literal: true

require "commonmarker"
require "rouge"

# Markdown converter replacing jekyll-commonmark-ghpages, which is pinned to commonmarker 0.23 and so cannot run on Ruby 4.
# It reproduces that plugin's output: kramdown-style heading ids (linked to by the TOC) and Rouge-highlighted code blocks.
class Jekyll::Converters::Markdown::CommonMarkRouge
  OPTIONS = {
    parse: { smart: true },
    render: { unsafe: true, hardbreaks: false, github_pre_lang: false, escaped_char_spans: false },
    extension: { footnotes: true, tasklist: false, shortcodes: false, header_ids: nil },
  }.freeze
  PLUGINS = { syntax_highlighter: nil }.freeze

  def initialize(_config); end

  def convert(content)
    doc = Commonmarker.parse(content.encode(Encoding::UTF_8), options: OPTIONS)
    used_ids = Hash.new(-1)
    doc.walk do |node|
      case node.type
      when :heading then replace_with_html(node, heading_html(node, used_ids))
      when :code_block
        html = highlighted_code_html(node)
        replace_with_html(node, html) if html
      end
    end
    doc.to_html(options: OPTIONS, plugins: PLUGINS)
  end

  private

  def replace_with_html(node, html)
    block = Commonmarker::Node.new(:html_block)
    block.literal = html
    node.insert_before(block)
    node.delete
  end

  def heading_html(node, used_ids)
    level = node.header_level
    content = node.to_html(options: OPTIONS, plugins: PLUGINS)[%r{\A<h#{level}>(.*)</h#{level}>\n?\z}m, 1]
    "<h#{level} id=\"#{unique_id(content, used_ids)}\">#{content}</h#{level}>\n"
  end

  # Same ids as kramdown and jekyll-commonmark-ghpages: "2009" becomes "section", repeats get "-1", "-2"...
  def unique_id(content, used_ids)
    id = content.sub(/^[^a-zA-Z]+/, "").tr("^a-zA-Z0-9 -", "").tr(" ", "-").downcase
    id = "section" if id.empty?
    count = used_ids[id] += 1
    count.zero? ? id : "#{id}-#{count}"
  end

  # Rouge-highlighted HTML for a fenced code block, or nil when it has no known language.
  def highlighted_code_html(node)
    lang = node.fence_info.to_s.split(/[\s,]/).first
    return unless lang

    lexer = Rouge::Lexer.find_fancy(lang, node.string_content)
    return unless lexer

    formatted = Rouge::Formatters::HTMLLegacy.new(css_class: "highlight").format(lexer.lex(node.string_content))
    "<div class=\"language-#{lang} highlighter-rouge\">#{formatted}</div>\n"
  end
end
