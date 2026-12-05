package services

import (
	"database/sql"
	"os"
	"t3/m/v2/models"

	_ "github.com/glebarez/go-sqlite"
)

func QueryLocations(queryString string) ([]string, error) {
	db, err := sql.Open("sqlite", os.Getenv("DB_PATH"))
	if err != nil {
		return nil, err
	}
	defer db.Close()

	query := `SELECT DISTINCT city FROM sites WHERE city LIKE ? UNION SELECT DISTINCT region FROM sites WHERE region LIKE ? UNION SELECT DISTINCT department FROM sites WHERE department LIKE ? LIMIT 10;`

	stmt, err := db.Prepare(query)
	if err != nil {
		return nil, err
	}
	defer stmt.Close()

	pattern := "%" + queryString + "%"
	rows, err := stmt.Query(pattern, pattern, pattern)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var locations []string

	for rows.Next() {
		var location string

		err := rows.Scan(&location)
		if err != nil {
			return nil, err
		}

		locations = append(locations, location)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return locations, nil
}

func CheckIfLocationExistsInDB(location string) (bool, error) {
	db, err := sql.Open("sqlite", os.Getenv("DB_PATH"))
	if err != nil {
		return false, err
	}
	defer db.Close()

	query := `SELECT EXISTS(SELECT 1 FROM sites WHERE city = ? OR region = ? OR department = ? OR postcode = ?);`

	stmt, err := db.Prepare(query)
	if err != nil {
		return false, err
	}
	defer stmt.Close()

	var exists bool

	err = stmt.QueryRow(location, location, location, location).Scan(&exists)
	if err != nil {
		return false, err
	}

	return exists, nil
}

// QuerySitesFromDB returns the sites of one type in a place, most visited first,
// so the planner starts each trip from the best-known site.
func QuerySitesFromDB(parameters models.Parameters) ([]models.Site, error) {
	var sites []models.Site
	l := parameters.Location
	err := models.DB.
		Where("(city = ? OR region = ? OR department = ? OR postcode = ?) AND type = ?", l, l, l, l, parameters.Types).
		Order("visitors DESC, id").
		Find(&sites).Error
	return sites, err
}
