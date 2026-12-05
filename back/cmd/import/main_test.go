package main

import (
	"slices"
	"testing"
)

func TestList(t *testing.T) {
	cases := map[string][]string{
		``:                               nil,
		`plain`:                          {"plain"},
		`["a","b"]`:                      {"a", "b"},
		`["Musée"],["Monument"],[],[""]`: {"Musée", "Monument"},
	}
	for in, want := range cases {
		if got := list(in); !slices.Equal(got, want) {
			t.Errorf("list(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestText(t *testing.T) {
	got := text([]string{`<p>Phare d&rsquo,Eckmühl.&nbsp,L’ancien <b>phare</b></p>`, `<p>suite , fin</p>`})
	if want := "Phare d’Eckmühl. L’ancien phare suite, fin"; got != want {
		t.Errorf("text = %q, want %q", got, want)
	}
}
